"""Train the experimental model on verified references with synthetic N masks.

This does not train on real damaged ancient reads. Validation holds out a
contiguous region of each same accession, so it is a prototype check, not an
independent-specimen or research-grade benchmark.
"""

from __future__ import annotations

import copy
import json
import os
import random
import re
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.optim as optim

from model import AncientDNAReconstructionNet, BASE_TO_IDX


BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BACKEND_DIR.parent
GENOMES_DIR = PROJECT_DIR / "data" / "authentic_genomes"
MANIFEST_PATH = GENOMES_DIR / "manifest.json"
WEIGHTS_DIR = BACKEND_DIR / "weights"
WEIGHTS_PATH = WEIGHTS_DIR / "dna_reconstruction_model.pt"
METRICS_PATH = PROJECT_DIR / "public" / "data" / "metrics.json"
WINDOW_SIZE = 128
MASK_RATE = 0.20


def set_seed(seed: int = 42) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)


def read_fasta(path: Path, expected_accession: str, expected_header: str) -> str:
    lines = [line.strip() for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    if not lines or not lines[0].startswith(">"):
        raise ValueError(f"Invalid FASTA: {path}")
    if lines[0][1:] != expected_header or lines[0][1:].split()[0] != expected_accession:
        raise ValueError(f"FASTA accession/header mismatch: {path}")
    raw = "".join(lines[1:]).upper()
    # Keep the sequence source intact on disk; treat IUPAC ambiguities as
    # unknown input and never score them as known training targets.
    return "".join(base if base in "ACGT" else "N" for base in raw)


def load_references():
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    if manifest.get("status") != "accession_and_header_verified":
        raise ValueError("Genome manifest is not marked accession/header verified.")
    species = manifest["training_species"]
    genomes = {}
    for species_id in species:
        record = manifest["species"][species_id]
        fasta = GENOMES_DIR / f"{species_id}_extinct.fasta"
        sequence = read_fasta(fasta, record["extinct_accession"], record["extinct_header"])
        if len(sequence) != record["extinct_length"] or len(sequence) < WINDOW_SIZE * 2:
            raise ValueError(f"Reference length check failed for {species_id}.")
        genomes[species_id] = {"sequence": sequence, "metadata": record}
        print(f"Verified {species_id}: {record['extinct_accession']} · {len(sequence):,} bp")
    return genomes, species


def mask_window(sequence: str) -> tuple[str, list[int]]:
    damaged = list(sequence)
    masked = set()
    # Mix short contiguous gaps with scattered missing calls. This is only a
    # synthetic exercise that matches the UI's N-mask demo.
    if random.random() < 0.55:
        length = random.randint(6, 28)
        start = random.randint(0, max(0, len(sequence) - length))
        positions = range(start, min(len(sequence), start + length))
    else:
        positions = [i for i, base in enumerate(sequence) if base in "ACGT" and random.random() < MASK_RATE]
    for index in positions:
        if sequence[index] in "ACGT":
            damaged[index] = "N"
            masked.add(index)
    if not masked:
        canonical_positions = [i for i, base in enumerate(sequence) if base in "ACGT"]
        if canonical_positions:
            index = random.choice(canonical_positions)
            damaged[index] = "N"
            masked.add(index)
    return "".join(damaged), sorted(masked)


def make_examples(genomes, species_order, samples_per_species=700):
    train_x, train_y, train_species, train_mask = [], [], [], []
    val_x, val_y, val_species, val_mask = [], [], [], []
    split_metadata = {}

    def add(destination, clean_window, species_index):
        xs, ys, labels, masks = destination
        damaged, masked = mask_window(clean_window)
        xs.append([BASE_TO_IDX.get(base, BASE_TO_IDX["N"]) for base in damaged])
        ys.append([BASE_TO_IDX.get(base, 0) for base in clean_window])
        labels.append(species_index)
        mask = [False] * WINDOW_SIZE
        for index in masked:
            mask[index] = True
        masks.append(mask)

    train = (train_x, train_y, train_species, train_mask)
    validation = (val_x, val_y, val_species, val_mask)
    for species_index, species_id in enumerate(species_order):
        sequence = genomes[species_id]["sequence"]
        split = int(len(sequence) * 0.8)
        split_metadata[species_id] = {"trainingRegionEnd": split, "validationRegionStart": split}
        train_sequence, val_sequence = sequence[:split], sequence[split:]
        for _ in range(samples_per_species):
            start = random.randrange(0, len(train_sequence) - WINDOW_SIZE + 1)
            add(train, train_sequence[start : start + WINDOW_SIZE], species_index)
        val_samples = max(100, samples_per_species // 4)
        for _ in range(val_samples):
            start = random.randrange(0, len(val_sequence) - WINDOW_SIZE + 1)
            add(validation, val_sequence[start : start + WINDOW_SIZE], species_index)

    def tensorize(examples):
        xs, ys, labels, masks = examples
        return (
            torch.tensor(xs, dtype=torch.long),
            torch.tensor(ys, dtype=torch.long),
            torch.tensor(labels, dtype=torch.long),
            torch.tensor(masks, dtype=torch.bool),
        )

    return tensorize(train), tensorize(validation), split_metadata


def main() -> None:
    set_seed()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    genomes, species_order = load_references()
    train_data, val_data, split_metadata = make_examples(genomes, species_order)
    train_x, train_y, train_species, train_masks = (x.to(device) for x in train_data)
    val_x, val_y, val_species, val_masks = (x.to(device) for x in val_data)

    model = AncientDNAReconstructionNet(num_species=len(species_order)).to(device)
    base_loss = nn.CrossEntropyLoss()
    optimizer = optim.AdamW(model.parameters(), lr=0.0015, weight_decay=1e-4)
    epochs, batch_size = 12, 64
    scheduler = optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs)
    history = []
    best_state = None
    best_key = float("inf")
    best_epoch = 0

    for epoch in range(1, epochs + 1):
        model.train()
        permutation = torch.randperm(train_x.shape[0], device=device)
        epoch_loss = 0.0
        for offset in range(0, len(permutation), batch_size):
            indices = permutation[offset : offset + batch_size]
            xb, yb = train_x[indices], train_y[indices]
            sb, mb = train_species[indices], train_masks[indices]
            optimizer.zero_grad()
            base_logits, _species_logits = model(xb)
            if not mb.any():
                continue
            loss_b = base_loss(base_logits[mb], yb[mb])
            loss_b.backward()
            optimizer.step()
            epoch_loss += loss_b.item() * len(indices)
        scheduler.step()

        model.eval()
        with torch.no_grad():
            val_base_logits, _val_species_logits = model(val_x)
            val_base_loss = base_loss(val_base_logits[val_masks], val_y[val_masks]).item()
            base_pred = val_base_logits.argmax(dim=-1)
            masked_total = val_masks.sum().item()
            masked_accuracy = (((base_pred == val_y) & val_masks).sum().item() / max(masked_total, 1))
        validation_loss = val_base_loss
        train_loss = epoch_loss / max(len(train_x), 1)
        row = {
            "epoch": epoch,
            "trainingLoss": round(train_loss, 4),
            "validationLoss": round(validation_loss, 4),
            "validationMaskedBaseLoss": round(val_base_loss, 4),
            "maskedBaseAccuracy": round(masked_accuracy * 100, 2),
            "speciesAccuracy": None,
        }
        history.append(row)
        print(
            f"Epoch {epoch:02d}/{epochs} · train loss {train_loss:.4f} · "
            f"held-out synthetic masked-base accuracy {masked_accuracy * 100:.2f}%"
        )
        if validation_loss < best_key:
            best_key = validation_loss
            best_epoch = epoch
            best_state = {key: value.detach().cpu().clone() for key, value in model.state_dict().items()}

    if best_state is None:
        raise RuntimeError("Training failed to produce a checkpoint.")

    WEIGHTS_DIR.mkdir(parents=True, exist_ok=True)
    checkpoint_tmp = str(WEIGHTS_PATH) + ".tmp"
    torch.save(
        {
            "model_state_dict": best_state,
            "species_list": species_order,
            "trainingProtocol": "verified_mtDNA_synthetic_N_masks_v1",
            "datasetScope": "Verified NCBI mitochondrial reference sequences; artificial N masks only; no observed ancient damaged reads; no independent-specimen validation.",
            "selectedEpoch": best_epoch,
        },
        checkpoint_tmp,
    )
    os.replace(checkpoint_tmp, WEIGHTS_PATH)

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    total_reference_bp = sum(len(genomes[species_id]["sequence"]) for species_id in species_order)
    metrics = {
        "model": {
            "name": "PaleoGenome sequence-model prototype",
            "architecture": "Dilated 1D-CNN + bidirectional GRU; only base filling is trained and evaluated",
            "version": "verified-mtDNA-synthetic-mask-v1",
            "status": "research_prototype",
            "datasetSummary": (
                f"{len(species_order)} accession/header-verified mitochondrial references "
                f"({total_reference_bp:,} bp total). Training masks are simulated; "
                "no damaged ancient sequencing reads are included."
            ),
            "trainingConfiguration": {
                "epochs": epochs,
                "selectedEpoch": best_epoch,
                "batchSize": batch_size,
                "optimizer": "AdamW",
                "learningRate": 0.0015,
                "lossFunction": "Cross entropy on synthetically masked canonical bases only",
                "maskRate": MASK_RATE,
            },
            "referenceAccessions": {
                species_id: manifest["species"][species_id]["extinct_accession"]
                for species_id in species_order
            },
        },
        "trainingHistory": history,
        "syntheticValidationOnly": {
            "selectedEpoch": best_epoch,
            "maskedBaseAccuracy": round(history[best_epoch - 1]["maskedBaseAccuracy"] / 100, 4),
            "evaluatedMaskedPositions": int(val_masks.sum().item()),
            "scope": "Synthetic N-mask reconstruction on held-out contiguous regions of the same reference accessions; not independent specimens, real damaged reads, or research-grade validation.",
            "splitStrategy": "First 80% of each reference accession for training windows; final 20% for validation windows.",
            "maskOnly": True,
            "speciesIdentificationEnabledInApp": False,
        },
    }
    METRICS_PATH.parent.mkdir(parents=True, exist_ok=True)
    METRICS_PATH.write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")
    print(f"Saved checkpoint: {WEIGHTS_PATH}")
    print(f"Saved honest training metrics: {METRICS_PATH}")


if __name__ == "__main__":
    main()
