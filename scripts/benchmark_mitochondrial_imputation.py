"""Compare honest synthetic-mask baselines across the curated mtDNA set."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import torch
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from model import AncientDNAReconstructionNet, BASE_TO_IDX  # noqa: E402
from reference_alignment import align_query_to_reference  # noqa: E402

DATA = ROOT / "data" / "authentic_genomes"
MANIFEST = json.loads((DATA / "manifest.json").read_text())
CKPT_PATH = ROOT / "backend" / "weights" / "dna_reconstruction_model.pt"
CKPT = torch.load(CKPT_PATH, map_location="cpu", weights_only=False)
WINDOW = int(CKPT.get("window_size", 128))
MASK_WIDTH = 20


def fasta(path: Path) -> str:
    return "".join(line.strip().upper() for line in path.read_text().splitlines() if not line.startswith(">"))


def align_reference(reference: str, target: str) -> list[str | None]:
    query_to_reference, _aligned, _offset, _support = align_query_to_reference(reference, target)
    mapped: list[str | None] = [None] * len(target)
    for target_position, reference_position in query_to_reference.items():
        mapped[target_position] = reference[reference_position]
    return mapped


def markov_predict(train: str, left: str, right: str) -> str:
    counts = {}
    for order in (3, 2, 1, 0):
        table = {}
        for i in range(order, len(train)):
            context = train[i - order:i] if order else ""
            if train[i] in "ACGT":
                bucket = table.setdefault(context, {b: 0 for b in "ACGT"})
                bucket[train[i]] += 1
        counts[order] = table
    out = []
    for offset in range(MASK_WIDTH):
        candidates = []
        for pos in (len(left) + offset, len(left) - 1 - offset):
            if pos < 0 or pos >= len(right):
                continue
            context = right[max(0, pos - 3):pos]
            for order in (3, 2, 1, 0):
                table = counts[order]
                key = context[-order:] if order else ""
                row = table.get(key)
                if row and sum(row.values()):
                    candidates.append(max(row, key=row.get))
                    break
        out.append(max("ACGT", key=lambda b: candidates.count(b)) if candidates else "N")
    return "".join(out)


def main() -> None:
    species = MANIFEST["training_species"]
    names = {}
    sequences = {}
    relatives = {}
    for sid in species:
        rec = MANIFEST["species"][sid]
        names[sid] = rec["common_name"]
        sequences[sid] = fasta(DATA / f"{sid}_extinct.fasta")
        relatives[sid] = fasta(DATA / f"{sid}_sister_relative.fasta")

    model = AncientDNAReconstructionNet(num_species=len(species))
    model.load_state_dict(CKPT["model_state_dict"])
    model.eval()

    totals = {k: [0, 0] for k in ("neural", "same_reference_context", "sister_reference")}
    by_species = {}
    for sid in species:
        seq = sequences[sid]
        split = int(len(seq) * 0.8)
        val_start = split
        masked_reference_query = list(seq)
        masked_validation_positions = set()
        for window_start in range(val_start, len(seq) - WINDOW + 1, WINDOW):
            for gap_start in (24, 80):
                masked_validation_positions.update(range(window_start + gap_start, window_start + gap_start + MASK_WIDTH))
        for position in masked_validation_positions:
            masked_reference_query[position] = "N"
        refmap = align_reference(relatives[sid], "".join(masked_reference_query))
        scores = {k: [0, 0] for k in totals}
        # Non-overlapping windows make the evaluation deterministic and easy to audit.
        for start in range(val_start, len(seq) - WINDOW + 1, WINDOW):
            clean = seq[start:start + WINDOW]
            if any(b not in "ACGT" for b in clean):
                continue
            # Two 20-base gaps per window, at separated positions.
            for mask_start in (24, 80):
                masked = clean[:mask_start] + "N" * MASK_WIDTH + clean[mask_start + MASK_WIDTH:]
                x = torch.tensor([[BASE_TO_IDX.get(b, BASE_TO_IDX["N"]) for b in masked]], dtype=torch.long)
                with torch.no_grad():
                    logits, _ = model(x)
                neural = "".join("ACGT"[i] for i in logits[0, mask_start:mask_start + MASK_WIDTH].argmax(-1).tolist())
                # Context baseline learned only from the first 80% of this accession.
                ctx = seq[:split]
                left = ctx[-3:]
                markov = markov_predict(ctx, left, clean[mask_start + MASK_WIDTH:])
                pos0 = start + mask_start
                sister = "".join(refmap[p] or "N" for p in range(pos0, pos0 + MASK_WIDTH))
                truth = clean[mask_start:mask_start + MASK_WIDTH]
                for key, pred in (("neural", neural), ("same_reference_context", markov), ("sister_reference", sister)):
                    correct = sum(a == b for a, b in zip(pred, truth))
                    scores[key][0] += correct
                    scores[key][1] += len(truth)
                    totals[key][0] += correct
                    totals[key][1] += len(truth)
        by_species[sid] = {
            "commonName": names[sid],
            "methods": {k: {"correct": v[0], "evaluated": v[1], "accuracy": round(v[0] / v[1], 4) if v[1] else None} for k, v in scores.items()},
            "sisterReferenceIdentityToTarget": round(sum(a == b for a, b in zip(refmap, seq) if a is not None) / max(sum(base is not None for base in refmap), 1), 4),
            "sisterReferenceCoverageToTarget": round(sum(base is not None for base in refmap) / len(seq), 4),
            "validationRegion": {"start1Based": split + 1, "end1Based": len(seq)},
        }
        print(names[sid], {k: round(v[0] / v[1], 4) if v[1] else None for k, v in scores.items()})

    report = {
        "title": "Synthetic mitochondrial gap-fill baseline comparison",
        "generatedAt": "2026-11-29",
        "scope": "Curated reference sequences with simulated 20-base N gaps in final 20% contiguous region of the same accession. This does not test real ancient reads, deamination repair, independent specimens, or species identification.",
        "windowSize": WINDOW,
        "masking": "Two 20-base contiguous gaps per non-overlapping validation window; target bases were known reference bases.",
        "methods": {
            "neural": "Current trained CNN + BiGRU checkpoint.",
            "same_reference_context": "Order-0 to order-3 nucleotide-context lookup trained on first 80% of the target accession.",
            "sister_reference": "Origin-aware transfer from the listed living-relative mitochondrial reference; unresolved alignment columns count incorrect.",
        },
        "overall": {k: {"correct": v[0], "evaluated": v[1], "accuracy": round(v[0] / v[1], 4) if v[1] else None} for k, v in totals.items()},
        "bySpecies": by_species,
        "interpretation": "Reference-assisted completion can look highly accurate when a close reference exists because it copies homologous bases; it is not de novo ancestral reconstruction and cannot resolve true extinct-specific variants. These scores must not be described as real ancient-DNA model accuracy.",
    }
    out = ROOT / "public" / "data" / "imputation-benchmark.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print("Wrote", out)
    print("Overall", report["overall"])


if __name__ == "__main__":
    main()
