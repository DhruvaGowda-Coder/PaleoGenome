"""Download and verify the mitochondrial references used by the prototype.

The model uses these public reference sequences with simulated N masks. They
are not observed ancient damaged reads and do not constitute a validated
ancient-DNA training set.
"""

from __future__ import annotations

import json
import re
import shutil
import time
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path


BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BACKEND_DIR.parent
GENOMES_DIR = PROJECT_DIR / "data" / "authentic_genomes"
ARCHIVE_DIR = PROJECT_DIR / "data" / "unverified_accessions"
MANIFEST_PATH = GENOMES_DIR / "manifest.json"

# A species is eligible only when its exact NCBI accession and FASTA organism
# name agree. Smilodon fatalis is intentionally omitted: this repo previously
# used a plant plastid under that label, and no verified S. fatalis mitogenome
# was found for this prototype.
RECORDS = {
    "mammoth": {
        "name": "Woolly Mammoth",
        "scientific_name": "Mammuthus primigenius",
        "extinct": ("NC_007596.2", "Mammuthus primigenius"),
        "relative": ("NC_005129.2", "Elephas maximus"),
        "relative_name": "Asian Elephant (Elephas maximus)",
    },
    "woolly_rhino": {
        "name": "Woolly Rhinoceros",
        "scientific_name": "Coelodonta antiquitatis",
        "extinct": ("NC_012681.1", "Coelodonta antiquitatis"),
        "relative": ("NC_012684.1", "Dicerorhinus sumatrensis"),
        "relative_name": "Sumatran Rhinoceros (Dicerorhinus sumatrensis)",
    },
    "cave_bear": {
        "name": "Cave Bear",
        "scientific_name": "Ursus spelaeus",
        "extinct": ("NC_011112.1", "Ursus spelaeus"),
        "relative": ("NC_003427.1", "Ursus arctos"),
        "relative_name": "Brown Bear (Ursus arctos)",
    },
    "passenger_pigeon": {
        "name": "Passenger Pigeon",
        "scientific_name": "Ectopistes migratorius",
        "extinct": ("NC_042502.1", "Ectopistes migratorius"),
        "relative": ("KX902240.1", "Patagioenas fasciata"),
        "relative_name": "Band-tailed Pigeon (Patagioenas fasciata)",
    },
    "stellers_seacow": {
        "name": "Steller's Sea Cow",
        "scientific_name": "Hydrodamalis gigas",
        "extinct": ("NC_040161.1", "Hydrodamalis gigas"),
        "relative": ("NC_003314.1", "Dugong dugon"),
        "relative_name": "Dugong (Dugong dugon)",
    },
    "dodo": {
        "name": "Dodo",
        "scientific_name": "Raphus cucullatus",
        "extinct": ("NC_031864.1", "Raphus cucullatus"),
        "relative": ("NC_031869.1", "Caloenas nicobarica"),
        "relative_name": "Nicobar Pigeon (Caloenas nicobarica)",
    },
    "quagga": {
        "name": "Quagga",
        "scientific_name": "Equus quagga quagga",
        "extinct": ("NC_044858.1", "Equus burchellii quagga"),
        "relative": ("NC_018781.1", "Equus burchellii chapmani"),
        "relative_name": "Plains Zebra (Equus quagga)",
    },
    "thylacine": {
        "name": "Thylacine",
        "scientific_name": "Thylacinus cynocephalus",
        "extinct": ("NC_011944.1", "Thylacinus cynocephalus"),
        "relative": ("NC_011949.1", "Myrmecobius fasciatus"),
        "relative_name": "Numbat (Myrmecobius fasciatus)",
    },
    "irish_elk": {
        "name": "Irish Elk",
        "scientific_name": "Megaloceros giganteus",
        "extinct": ("MW802558.1", "Megaloceros giganteus"),
        "relative": ("PZ692499.1", "Dama dama"),
        "relative_name": "Fallow Deer (Dama dama)",
    },
}


def fetch_fasta(accession: str, expected_name: str) -> tuple[str, str]:
    params = urllib.parse.urlencode(
        {"db": "nuccore", "id": accession, "rettype": "fasta", "retmode": "text"}
    )
    request = urllib.request.Request(
        f"https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?{params}",
        headers={"User-Agent": "PaleoGenomePrototype/1.0 (reference curation)"},
    )
    with urllib.request.urlopen(request, timeout=45) as response:
        text = response.read().decode("utf-8")
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not lines or not lines[0].startswith(">"):
        raise ValueError(f"NCBI did not return a FASTA header for {accession}.")
    header = lines[0][1:]
    observed_accession = header.split()[0]
    if observed_accession != accession:
        raise ValueError(f"Expected {accession}; NCBI returned {observed_accession}.")
    if expected_name.casefold() not in header.casefold():
        raise ValueError(
            f"Accession {accession} is labeled '{header}', not expected '{expected_name}'."
        )
    sequence = "".join(lines[1:]).upper()
    if len(sequence) < 1_000 or re.search(r"[^ACGTRYSWKMBDHVN]", sequence):
        raise ValueError(f"{accession} has an unexpected or non-canonical sequence.")
    return header, sequence


def write_fasta(path: Path, header: str, sequence: str) -> None:
    wrapped = "\n".join(sequence[i : i + 80] for i in range(0, len(sequence), 80))
    path.write_text(f">{header}\n{wrapped}\n", encoding="utf-8")


def main() -> None:
    GENOMES_DIR.mkdir(parents=True, exist_ok=True)
    existing = list(GENOMES_DIR.glob("*.fasta"))
    if existing:
        ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
        for source in existing:
            destination = ARCHIVE_DIR / f"{source.stem}.pre_curation.fasta"
            if destination.exists():
                destination = ARCHIVE_DIR / f"{source.stem}.{int(time.time())}.pre_curation.fasta"
            shutil.copy2(source, destination)

    manifest = {
        "status": "accession_and_header_verified",
        "verified_on": date.today().isoformat(),
        "training_scope": "Public mitochondrial reference sequences with simulated N masking only; no real damaged ancient reads.",
        "species": {},
    }
    for species_id, record in RECORDS.items():
        entry = {
            "common_name": record["name"],
            "scientific_name": record["scientific_name"],
            "relative_name": record["relative_name"],
        }
        for role, key in (("extinct", "extinct"), ("sister_relative", "relative")):
            accession, expected_name = record[key]
            header, sequence = fetch_fasta(accession, expected_name)
            path = GENOMES_DIR / f"{species_id}_{role}.fasta"
            write_fasta(path, header, sequence)
            entry[f"{role}_accession"] = accession
            entry[f"{role}_header"] = header
            entry[f"{role}_length"] = len(sequence)
            entry[f"{role}_ambiguous_iupac_bases"] = sum(base not in "ACGTN" for base in sequence)
            entry[f"{role}_record_url"] = f"https://www.ncbi.nlm.nih.gov/nuccore/{accession}"
            time.sleep(0.36)
        manifest["species"][species_id] = entry
        print(
            f"Verified {species_id}: {entry['extinct_accession']} "
            f"({entry['extinct_length']} bp), relative {entry['sister_relative_accession']} "
            f"({entry['sister_relative_length']} bp)"
        )

    manifest["training_species"] = list(RECORDS)
    manifest["ambiguity_handling"] = "IUPAC ambiguity symbols are preserved in downloaded FASTA files and treated as unknown N during model training and inference."
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Saved verified manifest: {MANIFEST_PATH}")
    print("Excluded Smilodon fatalis: no verified reference was configured.")


if __name__ == "__main__":
    main()
