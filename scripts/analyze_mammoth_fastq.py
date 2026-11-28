"""Reproducible, dependency-free QC summary for the ENA Krestovka pilot reads.

This performs FASTQ-level quality control only. It does not map reads, infer
damage, reconstruct sequence, or assess model accuracy.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import sys
import argparse
import urllib.request
from collections import Counter
from datetime import date
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
RUN = "ERR5032110"
SAMPLE = "SAMEA7589428"
INPUTS = [
    ROOT / "data/research/mammoth_raw_pilot/ERR5032110_1.fastq.gz",
    ROOT / "data/research/mammoth_raw_pilot/ERR5032110_2.fastq.gz",
]
DOWNLOADS = [
    "https://ftp.sra.ebi.ac.uk/vol1/fastq/ERR503/000/ERR5032110/ERR5032110_1.fastq.gz",
    "https://ftp.sra.ebi.ac.uk/vol1/fastq/ERR503/000/ERR5032110/ERR5032110_2.fastq.gz",
]
OUTPUT = ROOT / "public/data/mammoth-pilot.json"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def summarize(path: Path) -> dict:
    if not path.exists():
        raise FileNotFoundError(f"Missing {path}. Download both ENA FASTQ files first.")

    reads = bases = quality_sum = quality_bases = 0
    base_counts: Counter[str] = Counter()
    length_counts: Counter[int] = Counter()
    with gzip.open(path, "rt", encoding="ascii", newline="") as handle:
        while True:
            header = handle.readline()
            if not header:
                break
            sequence = handle.readline().strip().upper()
            separator = handle.readline()
            quality = handle.readline().strip()
            if not sequence or not separator.startswith("+") or len(sequence) != len(quality):
                raise ValueError(f"Malformed FASTQ record {reads + 1} in {path.name}")
            reads += 1
            bases += len(sequence)
            length_counts[len(sequence)] += 1
            base_counts.update(sequence)
            quality_sum += sum(ord(char) - 33 for char in quality)
            quality_bases += len(quality)

    canonical = sum(base_counts[base] for base in "ACGT")
    return {
        "file": path.name,
        "bytes": path.stat().st_size,
        "sha256": sha256(path),
        "readCount": reads,
        "baseCount": bases,
        "meanReadLengthBp": round(bases / reads, 2) if reads else None,
        "readLengthDistribution": {str(k): v for k, v in sorted(length_counts.items())},
        "meanPhred33Quality": round(quality_sum / quality_bases, 2) if quality_bases else None,
        "baseCounts": {base: base_counts[base] for base in "ACGTN"},
        "otherSymbols": sum(value for base, value in base_counts.items() if base not in "ACGTN"),
        "ambiguousNPercent": round(base_counts["N"] * 100 / bases, 5) if bases else None,
        "gcPercentAmongCanonicalBases": round(
            (base_counts["G"] + base_counts["C"]) * 100 / canonical, 3
        ) if canonical else None,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download", action="store_true", help="download the two public ENA FASTQ files if missing")
    args = parser.parse_args()
    if args.download:
        for url, path in zip(DOWNLOADS, INPUTS):
            if not path.exists():
                path.parent.mkdir(parents=True, exist_ok=True)
                print(f"Downloading {path.name} from ENA...", flush=True)
                urllib.request.urlretrieve(url, path)
    summaries = [summarize(path) for path in INPUTS]
    if summaries[0]["readCount"] != summaries[1]["readCount"]:
        raise ValueError("Paired FASTQ files contain different numbers of reads.")
    if summaries[0]["readLengthDistribution"] != summaries[1]["readLengthDistribution"]:
        raise ValueError("Paired FASTQ files have different read-length distributions.")

    report = {
        "reportType": "raw_fastq_quality_control",
        "runAccession": RUN,
        "sampleAccession": SAMPLE,
        "sampleLabel": "Mammuthus sp. Krestovka",
        "projectAccession": "PRJEB42269",
        "analyzedOn": date.today().isoformat(),
        "method": "Streaming FASTQ parsing; read counts, lengths, Phred+33 qualities, base composition, ambiguous-base fraction, and SHA-256 input checksums.",
        "files": summaries,
        "pairedReadPairs": summaries[0]["readCount"],
        "totalReadPairsBases": summaries[0]["baseCount"] + summaries[1]["baseCount"],
        "interpretation": [
            "These are real public raw sequencing reads for the labeled Krestovka mammoth sample.",
            "This report is input quality control only; it does not map reads or reconstruct missing bases.",
            "No ancient-DNA damage profile or model accuracy can be inferred from these summary statistics.",
            "The sample is Mammuthus sp. Krestovka, not specifically Mammuthus primigenius.",
        ],
        "sources": [
            {"label": "ENA run", "url": "https://www.ebi.ac.uk/ena/browser/view/ERR5032110"},
            {"label": "ENA sample", "url": "https://www.ebi.ac.uk/ena/browser/view/SAMEA7589428"},
            {"label": "ENA project", "url": "https://www.ebi.ac.uk/ena/browser/view/PRJEB42269"},
            {"label": "van der Valk et al. 2021", "url": "https://doi.org/10.1038/s41586-021-03224-9"},
        ],
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Analysis failed: {error}", file=sys.stderr)
        raise
