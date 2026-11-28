"""Display metadata plus runtime references loaded from an audited manifest.

The model's references are accession/header-verified mitochondrial sequences.
The catalog itself does not imply that prototype species identification works.
"""

SPECIES_CATALOG = {
    "mammoth": {
        "id": "mammoth",
        "commonName": "Woolly Mammoth",
        "scientificName": "Mammuthus primigenius",
        "extinctionEra": "Late Pleistocene (~4,000 BP, Wrangel Island)",
        "fossilSites": "Siberian Permafrost (Taimyr, Wrangel Island, Yakutia)",
        "livingRelative": "Asian Elephant (Elephas maximus)",
        "divergence": "~5.8 Million Years Ago",
        "image": "/media/species/ai_mammoth.jpg",
        "livingImage": "/media/species/asian_elephant.jpg",
        "traits": [
            "Subcutaneous fat layer up to 10cm thick for severe Arctic cold survival",
            "TRPV3 thermosensitive ion channel mutations conferring cold insensitivity",
            "Chimeric hemoglobin with temperature-insensitive oxygen affinity (HbA)",
            "Dense dual-layer fur coat with long guard hairs and fine insulating underwool"
        ],
        "keyGenes": [
            "TRPV3 (cold perception)",
            "HBB (hemoglobin beta)",
            "MC1R (hair pigment)"
        ],
    },
    "thylacine": {
        "id": "thylacine",
        "commonName": "Thylacine (Tasmanian Tiger)",
        "scientificName": "Thylacinus cynocephalus",
        "extinctionEra": "Holocene (September 7, 1936, Beaumaris Zoo, Hobart)",
        "fossilSites": "Tasmania caves & dry rock shelters (Wet Cave, Ballawinne)",
        "livingRelative": "Numbat (Myrmecobius fasciatus)",
        "divergence": "~12-14 Million Years Ago",
        "image": "/media/species/ai_thylacine.jpg",
        "livingImage": "/media/species/tiger_quoll.jpg",
        "traits": [
            "Remarkable convergent evolution with placental canids (jaw & cranial biomechanics)",
            "Rear-opening abdominal pouch present in both females and vestigially in males",
            "120-degree jaw gape angle enabling wide-aperture biting predation",
            "Transverse dark lumbar striping across sandy brown pelage"
        ],
        "keyGenes": [
            "COL1A1 (skeletal morphology)",
            "PRDM16 (marsupial metabolism)",
            "MC1R (pelage pattern)"
        ],
    },
    "passenger_pigeon": {
        "id": "passenger_pigeon",
        "commonName": "Passenger Pigeon",
        "scientificName": "Ectopistes migratorius",
        "extinctionEra": "Holocene (September 1, 1914, Cincinnati Zoo)",
        "fossilSites": "Eastern North America hardwood forests & bone assemblages",
        "livingRelative": "Band-tailed Pigeon (Patagioenas fasciata)",
        "divergence": "~8 Million Years Ago",
        "image": "/media/species/ai_passenger_pigeon.jpg",
        "livingImage": "/media/species/mourning_dove.jpg",
        "traits": [
            "Hyper-social colonial breeding ecology forming billions-strong flocks",
            "Exceptional sustained flight speed exceeding 100 km/h with high aerodynamic wing-aspect",
            "Specialized high-efficiency crop milk production and rapid juvenile growth",
            "Dietary specialization on seasonal oak/beech mast crops"
        ],
        "keyGenes": [
            "ND2 (flight endurance ATP synthesis)",
            "CYTB (avian metabolic rate)",
            "AOC3 (energy regulation)"
        ],
    },
    "stellers_seacow": {
        "id": "stellers_seacow",
        "commonName": "Steller's Sea Cow",
        "scientificName": "Hydrodamalis gigas",
        "extinctionEra": "Historical Extinction (~1768, Commander Islands)",
        "fossilSites": "Bering Sea sub-polar littoral deposits (Bering and Copper Islands)",
        "livingRelative": "Dugong (Dugong dugon)",
        "divergence": "~22 Million Years Ago",
        "image": "/media/species/ai_stellers_seacow.jpg",
        "livingImage": "/media/species/dugong.jpg",
        "traits": [
            "Massive body gigantism reaching 9 meters and up to 10 metric tons",
            "Bark-like thickened epidermis (up to 7.5cm) protecting against pack-ice abrasion",
            "Complete loss of manual phalanges; forelimbs modified into hook-like stumps for surf anchoring",
            "Toothless keratinized mouth plates for shredding giant kelp (Nereocystis)"
        ],
        "keyGenes": [
            "LEP (metabolic insulation & leptin)",
            "EDA (epidermal armor)",
            "FAS (adipose fatty acid synthase)"
        ],
    },
    "smilodon": {
        "id": "smilodon",
        "commonName": "Saber-toothed Cat",
        "scientificName": "Smilodon fatalis",
        "extinctionEra": "Late Pleistocene (~10,000 BP, La Brea)",
        "fossilSites": "Rancho La Brea asphalt seeps, California; Talara tar seeps, Peru",
        "livingRelative": "Clouded Leopard (Neofelis nebulosa)",
        "divergence": "~20 Million Years Ago",
        "image": "/media/species/ai_smilodon.jpg",
        "livingImage": "/media/species/clouded_leopard.jpg",
        "traits": [
            "Elongated upper canines reaching up to 28 cm for precision throat-shearing predation",
            "Massive forelimb hyper-musculature for grappling large megaherbivores (bison, ground sloths)",
            "128-degree jaw gape angle with specialized craniomandibular kinetics",
            "Heavily reduced lumbar spine with short bobtail adapted for ambush rather than pursuit"
        ],
        "keyGenes": [
            "MYH16 (masticatory myosin)",
            "ACTA1 (skeletal muscle alpha-actin)",
            "COL1A2 (tendon collagen)"
        ],
    },
    "woolly_rhino": {
        "id": "woolly_rhino",
        "commonName": "Woolly Rhinoceros",
        "scientificName": "Coelodonta antiquitatis",
        "extinctionEra": "Late Pleistocene (~14,000 BP)",
        "fossilSites": "Siberian Permafrost (Chersky, Kolyma River Basin)",
        "livingRelative": "Sumatran Rhinoceros (Dicerorhinus sumatrensis)",
        "divergence": "~15 Million Years Ago",
        "image": "/media/species/ai_woolly_rhino.jpg",
        "livingImage": "/media/species/sumatran_rhino.jpg",
        "traits": [
            "Massive compressed nasal horn up to 1.3 meters long for sweeping snow away from winter vegetation",
            "Dense dual-layer shaggy wool coat with long dark brown guard hairs",
            "Prominent dorsal fat hump behind shoulders storing energy for Arctic winters",
            "Hyperselendont hypsodont molars specialized for tough steppe grasses and sedges"
        ],
        "keyGenes": [
            "LEPR (leptin receptor fat storage)",
            "KRTAP (keratin horn matrix)",
            "TRPV3 (cold tolerance)"
        ],
    },
    "cave_bear": {
        "id": "cave_bear",
        "commonName": "Giant Cave Bear",
        "scientificName": "Ursus spelaeus",
        "extinctionEra": "Late Pleistocene (~24,000 BP)",
        "fossilSites": "European karst caves (Potocka Zijalka, Jaskinia Niedzwiedzia)",
        "livingRelative": "Brown Bear (Ursus arctos)",
        "divergence": "~1.2 Million Years Ago",
        "image": "/media/species/ai_cave_bear.jpg",
        "livingImage": "/media/species/brown_bear.jpg",
        "traits": [
            "Massive domed skull with steep forehead and prominent sagittal crest",
            "Heavy body gigantism reaching up to 1,000 kg in males",
            "Dominantly herbivorous dental adaptations with enlarged molar grinding surface",
            "Prolonged multi-month winter denning hibernation biology in deep limestone caves"
        ],
        "keyGenes": [
            "FABP4 (fatty acid binding protein)",
            "MC4R (metabolic energy homeostasis)",
            "SLC2A4 (glucose transporter)"
        ],
    },
    "dodo": {
        "id": "dodo",
        "commonName": "The Dodo",
        "scientificName": "Raphus cucullatus",
        "extinctionEra": "Historical Extinction (~1662 AD, Mauritius)",
        "fossilSites": "Mare aux Songes marsh deposits, Mauritius",
        "livingRelative": "Nicobar Pigeon (Caloenas nicobarica)",
        "divergence": "~12-15 Million Years Ago",
        "image": "/media/species/ai_dodo.jpg",
        "livingImage": "/media/species/nicobar_pigeon.jpg",
        "traits": [
            "Flightless giant columbid evolution resulting from insular gigantism without mammalian predators",
            "Heavy hooked beak measuring up to 23 cm adapted for crushing hard Mauritian seeds and palm fruits",
            "Heavily robust pelvic girdle and powerful cursorial legs",
            "Keelless flat sternum with reduced wing bones incapable of flight"
        ],
        "keyGenes": [
            "TBX5 (forelimb regulation)",
            "BMP4 (craniofacial beak morphology)",
            "FGF8 (flight muscle adaptation)"
        ],
    },
    "quagga": {
        "id": "quagga",
        "commonName": "The Quagga",
        "scientificName": "Equus quagga quagga",
        "extinctionEra": "Historical Extinction (August 12, 1883, Amsterdam Zoo)",
        "fossilSites": "Karoo semi-arid plateau, South Africa",
        "livingRelative": "Plains Zebra comparator (Equus quagga)",
        "divergence": "~120,000 - 290,000 Years Ago",
        "image": "/media/species/ai_quagga.jpg",
        "livingImage": "/media/species/plains_zebra.jpg",
        "traits": [
            "Unique hybrid coat: vivid zebra striping confined to head, neck, and shoulders, fading to plain chestnut brown",
            "First extinct animal in human history to have ancient DNA sequenced (1984 by Higuchi et al.)",
            "Semi-arid grazing specialist adapted to seasonal rainfall on South African plains",
            "Genetic divergence confirms subspecies classification within Plains Zebra clade"
        ],
        "keyGenes": [
            "ASIP (agouti signaling pattern)",
            "TBX3 (dorsal stripe regulation)",
            "MC1R (coat color)"
        ],
    },
    "irish_elk": {
        "id": "irish_elk",
        "commonName": "Giant Irish Elk",
        "scientificName": "Megaloceros giganteus",
        "extinctionEra": "Early Holocene (~7,700 BP)",
        "fossilSites": "Irish peat bogs (Ballybetagh Bog, Dublin)",
        "livingRelative": "Fallow Deer (Dama dama)",
        "divergence": "~10 Million Years Ago",
        "image": "/media/species/ai_irish_elk.jpg",
        "livingImage": "/media/images/red_deer.jpg",
        "traits": [
            "Largest antlers of any known cervid: spanning up to 3.65 meters and weighing up to 40 kg",
            "High shoulder height reaching 2.1 meters at withers with prominent muscular hump",
            "Rapid seasonal antler osteogenesis requiring extraordinary calcium and phosphate mobilization",
            "Adapted for open grassland steppe rather than dense closed forests"
        ],
        "keyGenes": [
            "PTH1R (parathyroid calcium mobilization)",
            "RUNX2 (rapid bone morphogenesis)",
            "IGF1 (hyper-allometric growth)"
        ],
    }
}

# Load only records listed in the audited manifest. Short literals formerly
# embedded above were unverified and are intentionally no longer fallbacks.
import json
import os

GENOMES_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "authentic_genomes"))
MANIFEST_PATH = os.path.join(GENOMES_DIR, "manifest.json")

def _read_verified_record(species_id, role, metadata):
    suffix = "extinct" if role == "extinct" else "sister_relative"
    path = os.path.join(GENOMES_DIR, f"{species_id}_{suffix}.fasta")
    with open(path, "r", encoding="utf-8") as handle:
        lines = [line.strip() for line in handle if line.strip()]
    if not lines or not lines[0].startswith(">"):
        raise ValueError(f"Missing FASTA header for {species_id} {role}.")
    expected_header = metadata[f"{role}_header"]
    if lines[0][1:] != expected_header:
        raise ValueError(f"FASTA header does not match audited manifest: {path}")
    expected_accession = metadata[f"{role}_accession"]
    if lines[0][1:].split()[0] != expected_accession:
        raise ValueError(f"FASTA accession does not match audited manifest: {path}")
    return "".join(line.upper() for line in lines[1:])

if not os.path.exists(MANIFEST_PATH):
    raise RuntimeError("Verified genome manifest is missing; genomic inference is unavailable.")

with open(MANIFEST_PATH, "r", encoding="utf-8") as manifest_file:
    _genome_manifest = json.load(manifest_file)

if _genome_manifest.get("status") != "accession_and_header_verified":
    raise RuntimeError("Genome manifest has not passed accession and header verification.")

for _species_id, _catalog_entry in SPECIES_CATALOG.items():
    _metadata = _genome_manifest.get("species", {}).get(_species_id)
    _catalog_entry["referenceDNA"] = ""
    _catalog_entry["genomeAvailable"] = False
    if _metadata is None:
        continue
    _extinct_sequence = _read_verified_record(_species_id, "extinct", _metadata)
    _relative_sequence = _read_verified_record(_species_id, "sister_relative", _metadata)
    _catalog_entry["referenceDNA"] = _extinct_sequence
    _catalog_entry["fullReferenceDNA"] = _extinct_sequence
    _catalog_entry["sisterReferenceDNA"] = _relative_sequence
    _catalog_entry["livingRelative"] = _metadata["relative_name"]
    _catalog_entry["genomeAvailable"] = True
