import json
import os
from collections import deque
from time import monotonic
from typing import List, Optional

import torch
import torch.nn.functional as F
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from starlette.responses import JSONResponse

from model import AncientDNAReconstructionNet, BASE_TO_IDX, IDX_TO_BASE
from reference_alignment import align_query_to_reference
from species_data import SPECIES_CATALOG, _genome_manifest


EXPECTED_PROTOCOL = "verified_mtDNA_synthetic_N_masks_v1"
app = FastAPI(
    title="PaleoGenome Research Prototype API",
    description="Experimental sequence completion using simulated N-mask training.",
)
_RATE_WINDOW_SECONDS = 60
_MAX_INFERENCE_REQUESTS_PER_WINDOW = 12
_inference_requests: dict[str, deque[float]] = {}


@app.middleware("http")
async def limit_inference_requests(request: Request, call_next):
    if request.method != "POST" or request.url.path not in {"/api/reconstruct", "/api/reference-complete", "/api/reference-first-hybrid"}:
        return await call_next(request)
    client_id = request.client.host if request.client else "unknown"
    now = monotonic()
    recent = _inference_requests.setdefault(client_id, deque())
    while recent and now - recent[0] >= _RATE_WINDOW_SECONDS:
        recent.popleft()
    if len(recent) >= _MAX_INFERENCE_REQUESTS_PER_WINDOW:
        return JSONResponse(
            status_code=429,
            content={"detail": "Too many inference requests. Wait a minute and try again."},
            headers={"Retry-After": str(_RATE_WINDOW_SECONDS)},
        )
    recent.append(now)
    if len(_inference_requests) > 5000:
        cutoff = now - _RATE_WINDOW_SECONDS
        for key in [key for key, entries in _inference_requests.items() if not entries or entries[-1] < cutoff]:
            _inference_requests.pop(key, None)
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.getenv(
            "PALEOGENOME_CORS_ORIGINS",
            "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001",
        ).split(",")
        if origin.strip()
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
weights_path = os.path.join(os.path.dirname(__file__), "weights", "dna_reconstruction_model.pt")
metrics_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "data", "metrics.json"))
model = None
species_list: List[str] = []
model_checkpoint_loaded = False
model_checkpoint_protocol = "no verified checkpoint loaded"
model_checkpoint_scope = "Inference unavailable until the verified reference training run completes."


def load_or_init_model():
    global model, species_list, model_checkpoint_loaded, model_checkpoint_protocol, model_checkpoint_scope
    if not os.path.exists(weights_path):
        print("No verified prototype checkpoint found; inference is disabled.")
        return
    try:
        checkpoint = torch.load(weights_path, map_location=device, weights_only=False)
        protocol = checkpoint.get("trainingProtocol", "")
        if protocol != EXPECTED_PROTOCOL:
            raise ValueError("Checkpoint was trained with an unverified or outdated data pipeline.")
        checkpoint_species = checkpoint.get("species_list", [])
        if not checkpoint_species or any(name not in SPECIES_CATALOG for name in checkpoint_species):
            raise ValueError("Checkpoint species labels do not match the curated catalog.")
        candidate = AncientDNAReconstructionNet(num_species=len(checkpoint_species)).to(device)
        candidate.load_state_dict(checkpoint["model_state_dict"])
        candidate.eval()
        model = candidate
        species_list = checkpoint_species
        model_checkpoint_protocol = protocol
        model_checkpoint_scope = checkpoint.get("datasetScope", "Synthetic masks only; no observed ancient reads.")
        model_checkpoint_loaded = True
        print(f"Loaded verified-reference prototype checkpoint ({len(species_list)} taxa).")
    except Exception as exc:
        model = None
        species_list = []
        model_checkpoint_loaded = False
        model_checkpoint_protocol = "checkpoint rejected"
        model_checkpoint_scope = str(exc)
        print(f"Inference disabled: {exc}")


load_or_init_model()


class MaskRegion(BaseModel):
    start: int
    end: int


class ReconstructRequest(BaseModel):
    sequence: str
    maskedRegions: Optional[List[MaskRegion]] = None


class ReferenceCompleteRequest(BaseModel):
    sequence: str
    speciesId: str
    maskedRegions: Optional[List[MaskRegion]] = None


@app.get("/")
def read_root():
    return {
        "service": "PaleoGenome sequence-model prototype",
        "status": "online",
        "device": str(device),
        "modelLoaded": model_checkpoint_loaded,
        "trainingProtocol": model_checkpoint_protocol,
        "datasetScope": model_checkpoint_scope,
        "speciesClassificationAvailable": False,
        "note": "Outputs are experimental and are not validated on authentic damaged ancient reads.",
    }


@app.get("/health")
def health_check():
    if not model_checkpoint_loaded:
        raise HTTPException(status_code=503, detail="The verified prototype model is not loaded.")
    return {"status": "ok", "modelLoaded": True}


@app.get("/api/species")
def get_species():
    # Only return taxa with accession/header-verified references used in the
    # current checkpoint. Smilodon fatalis remains out until a valid record is sourced.
    return {
        sp_id: {
            key: value
            for key, value in SPECIES_CATALOG[sp_id].items()
            if key not in {"referenceDNA", "fullReferenceDNA", "sisterReferenceDNA"}
        }
        for sp_id in species_list
    }


@app.get("/api/metrics")
def get_metrics():
    if os.path.exists(metrics_path):
        with open(metrics_path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    return {"status": "Training metrics are not available yet."}


@app.post("/api/reconstruct")
def reconstruct_dna(req: ReconstructRequest):
    raw_seq = "".join(req.sequence.split()).upper()
    if model is None or not model_checkpoint_loaded:
        raise HTTPException(status_code=503, detail="No verified prototype checkpoint is loaded.")
    if not raw_seq:
        raise HTTPException(status_code=400, detail="Empty sequence provided.")
    if len(raw_seq) > 25_000:
        raise HTTPException(status_code=413, detail="This prototype accepts sequences up to 25,000 bases per request.")

    explicit_mask = [False] * len(raw_seq)
    for region in req.maskedRegions or []:
        if region.start < 1 or region.end < region.start or region.end > len(raw_seq):
            raise HTTPException(status_code=400, detail="Mask coordinates must be 1-based and inside the sequence.")
        for position in range(region.start - 1, region.end):
            explicit_mask[position] = True

    # Unknown and ambiguous IUPAC symbols become N inputs. The model is trained
    # only to fill N masks; known bases are copied and C-to-T damage is not fixed.
    seq_indices = [
        BASE_TO_IDX["N"] if base not in "ACGT" or explicit_mask[index] else BASE_TO_IDX[base]
        for index, base in enumerate(raw_seq)
    ]
    chunks = [seq_indices[start : start + 128] for start in range(0, len(seq_indices), 128)]
    predicted_bases = []
    confidence_by_position = []
    filled_scores = []

    with torch.no_grad():
        for start in range(0, len(chunks), 16):
            batch = chunks[start : start + 16]
            padded = [chunk + [BASE_TO_IDX["N"]] * (128 - len(chunk)) for chunk in batch]
            inputs = torch.tensor(padded, dtype=torch.long, device=device)
            base_logits, _ = model(inputs)
            probabilities = F.softmax(base_logits, dim=-1)
            for row, chunk in enumerate(batch):
                offset = (start + row) * 128
                for col, _ in enumerate(chunk):
                    position = offset + col
                    original = raw_seq[position]
                    should_fill = original not in "ACGT" or explicit_mask[position]
                    if should_fill:
                        score, base_index = probabilities[row, col].max(dim=-1)
                        predicted_bases.append(IDX_TO_BASE[int(base_index.item())])
                        score_value = round(float(score.item()) * 100, 2)
                        confidence_by_position.append(score_value)
                        filled_scores.append(score_value)
                    else:
                        predicted_bases.append(original)
                        confidence_by_position.append(None)

    return {
        "status": "success",
        "originalSequence": raw_seq,
        "reconstructedSequence": "".join(predicted_bases),
        "referenceSequence": None,
        "confidenceByPosition": confidence_by_position,
        "overallConfidence": round(sum(filled_scores) / len(filled_scores), 2) if filled_scores else None,
        "totalRepairedBases": len(filled_scores),
        "matchedSpecies": None,
        "speciesClassificationAvailable": False,
        "speciesClassificationNote": "Species identification is disabled pending independent validation.",
        "outputNote": "Experimental sequence completion with simulated N-mask training only. Scores are uncalibrated model probabilities, not accuracy; known-base deamination is not corrected.",
    }


@app.post("/api/reference-complete")
def reference_guided_candidate(req: ReferenceCompleteRequest):
    """Transfer aligned bases from a curated living relative for comparison."""
    raw_seq = "".join(req.sequence.split()).upper()
    if not raw_seq:
        raise HTTPException(status_code=400, detail="Empty sequence provided.")
    if len(raw_seq) > 25_000:
        raise HTTPException(status_code=413, detail="This prototype accepts sequences up to 25,000 bases per request.")
    if req.speciesId not in species_list:
        raise HTTPException(status_code=400, detail="Choose one of the nine taxa with verified reference pairs.")

    explicit_mask = [False] * len(raw_seq)
    for region in req.maskedRegions or []:
        if region.start < 1 or region.end < region.start or region.end > len(raw_seq):
            raise HTTPException(status_code=400, detail="Mask coordinates must be 1-based and inside the sequence.")
        for position in range(region.start - 1, region.end):
            explicit_mask[position] = True

    aligned_query = [base if base in "ACGT" and not explicit_mask[i] else "N" for i, base in enumerate(raw_seq)]
    relative = SPECIES_CATALOG[req.speciesId]["sisterReferenceDNA"]
    try:
        query_to_reference, aligned_query_positions, reference_offset, anchor_support = align_query_to_reference(
            relative, "".join(aligned_query)
        )
    except (IndexError, ValueError):
        raise HTTPException(status_code=422, detail="The sequence could not be aligned to this living-relative reference.")

    known_aligned = [
        position for position in aligned_query_positions
        if aligned_query[position] in "ACGT"
    ]
    if len(known_aligned) < 20:
        raise HTTPException(status_code=422, detail="At least 20 aligned, unmasked A/C/G/T bases are needed to anchor a comparison.")

    candidate = list(raw_seq)
    filled = []
    unresolved = []
    for position, original in enumerate(raw_seq):
        needs_fill = original not in "ACGT" or explicit_mask[position]
        if not needs_fill:
            continue
        ref_pos = query_to_reference.get(position)
        if ref_pos is None or relative[ref_pos] not in "ACGT":
            unresolved.append(position + 1)
            continue
        candidate[position] = relative[ref_pos]
        filled.append(position)

    matches = sum(aligned_query[position] == relative[query_to_reference[position]] for position in known_aligned)
    reference_accession = _genome_manifest["species"][req.speciesId]["sister_relative_accession"]
    return {
        "status": "candidate",
        "speciesId": req.speciesId,
        "livingRelative": SPECIES_CATALOG[req.speciesId]["livingRelative"],
        "referenceAccession": reference_accession,
        "originalSequence": raw_seq,
        "candidateSequence": "".join(candidate),
        "inputLength": len(raw_seq),
        "alignedBases": len(aligned_query_positions),
        "alignmentCoveragePercent": round(len(aligned_query_positions) / len(raw_seq) * 100, 2),
        "alignmentIdentityPercent": round(matches / len(known_aligned) * 100, 2),
        "referenceOriginOffset": reference_offset,
        "exactAnchorKmers": anchor_support,
        "basesTransferred": len(filled),
        "unresolvedPositions": unresolved,
        "note": "Candidate bases are copied from an aligned living-relative mitochondrial reference. They are not neural predictions or validated ancestral states; extinct-specific variants and C-to-T damage are not recovered.",
    }


@app.post("/api/reference-first-hybrid")
def reference_first_hybrid(req: ReferenceCompleteRequest):
    """Prefer aligned relative bases; use the unvalidated neural output only for gaps."""
    candidate = reference_guided_candidate(req)
    unresolved = candidate["unresolvedPositions"]
    fallback_positions = []
    if unresolved:
        neural = reconstruct_dna(ReconstructRequest(sequence=req.sequence, maskedRegions=req.maskedRegions))
        completed = list(candidate["candidateSequence"])
        for position in unresolved:
            predicted = neural["reconstructedSequence"][position - 1]
            if predicted in "ACGT":
                completed[position - 1] = predicted
                fallback_positions.append(position)
        candidate["candidateSequence"] = "".join(completed)
    remaining = [position for position in unresolved if position not in set(fallback_positions)]
    return {
        **candidate,
        "status": "hybrid_candidate",
        "method": "living-relative transfer with neural fallback",
        "neuralFallbackPositions": fallback_positions,
        "unresolvedPositions": remaining,
        "note": (
            "Known aligned positions are copied from the selected living-relative mitochondrial reference. "
            "The CNN + BiGRU supplies guesses only where alignment cannot provide a base. These fallback "
            "guesses are unvalidated; neither method recovers extinct-specific states or corrects C-to-T damage."
        ),
    }
