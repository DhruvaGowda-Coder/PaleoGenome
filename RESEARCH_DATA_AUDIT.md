# PaleoGenome: public ancient-DNA data audit

**Audit date:** 2026-11-29
**Purpose:** identify whether each extinct taxon shown by the site has public ancient sequencing reads suitable for a reproducible analysis. This is a source-discovery audit, not a completeness, quality, or permission-to-reuse review. Accession availability does not itself establish sample authenticity or suitability.

## Species-by-species status

| Site taxon | Public-data lead found | Read-level status for this project | Notes |
|---|---|---|---|
| Woolly mammoth (*Mammuthus primigenius*) | ENA **PRJEB42269** | **Strong pilot candidate** | Published ancient shotgun reads; multiple samples and genome comparisons are described. Select individual runs only after checking sample age, library, coverage, and metadata. [Study/data record](https://www.ebi.ac.uk/ena/browser/view/PRJEB42269) |
| Woolly rhinoceros (*Coelodonta antiquitatis*) | ENA **PRJEB35556**; a newer high-coverage specimen is reported in 2026 | **Usable lead; verify exact raw-read release** | The older project reports a nuclear genome plus mitogenomes. The newly reported Tumat specimen is promising, but its raw-read accession and sample metadata must be confirmed before inclusion. [BioProject](https://www.ncbi.nlm.nih.gov/bioproject/656980), [2026 study](https://academic.oup.com/gbe/article/18/1/evaf239/8414728) |
| Cave bear (*Ursus spelaeus* complex) | ENA **PRJEB27491** | **Usable** | Project record describes shotgun sequencing of four ancient cave bears and comparative bears. Check subspecies/lineage labels and sample-specific metadata; “cave bear complex” is not automatically one homogeneous taxon. [ENA project](https://www.ebi.ac.uk/ena/browser/view/PRJEB27491) |
| Passenger pigeon (*Ectopistes migratorius*) | NCBI **PRJNA381231** | **Usable, with sample-age caveat** | Public raw reads cover multiple tissue and subfossil samples. Separate historical museum tissue from genuinely ancient/subfossil material in the analysis. [NCBI BioProject](https://www.ncbi.nlm.nih.gov/bioproject/PRJNA381231) |
| Steller’s sea cow (*Hydrodamalis gigas*) | NCBI **PRJNA484555** | **Usable** | Published work reports ancient bone libraries and nuclear genome sequencing. Some analyses use dugong/manatee references; reproduce the published mapping choices and inspect per-library endogenous content. [Study](https://www.nature.com/articles/s41467-021-22567-5) |
| Dodo (*Raphus cucullatus*) | Verified mitochondrial reference **NC_031864.1**; historical sequence studies; a dodo genome has been reported, but this audit did not verify a public raw-read accession | **Reference-only for now** | A complete mitochondrial reference is useful for comparisons, but it is not raw ancient reads. Keep dodo out of read-level training/evaluation until a public, taxon-verified raw-read project is located. [NCBI reference](https://www.ncbi.nlm.nih.gov/nuccore/NC_031864.1), [Oxford sequencing project announcement](https://www.ox.ac.uk/news/2020-10-26-researchers-launch-project-whole-genome-sequencing-extinct-flightless-birds) |
| Quagga (*Equus quagga quagga*) | ENA **PRJEB7446** | **Strong candidate** | Published museum-sample genome data are deposited with equid reads. The extinct quagga is a subspecies within the plains-zebra lineage; use sample/library labels and avoid training/test leakage across related samples. [ENA project](https://www.ebi.ac.uk/ena/browser/view/PRJEB7446), [study](https://pmc.ncbi.nlm.nih.gov/articles/PMC4284605/) |
| Thylacine (*Thylacinus cynocephalus*) | NCBI **PRJNA416386**; other genome and historical-tissue studies | **Usable lead; distinguish DNA from RNA** | Public read records exist, but projects may contain different library types and tissues. Only DNA reads belong in a DNA reconstruction benchmark; the 2023 historical RNA work is not DNA training data. [Project listing](https://www.omicsdi.org/dataset/project/PRJNA416386), [chromosome-scale genome study](https://academic.oup.com/gbe/article/14/4/evac048/6555629) |
| Giant Irish elk (*Megaloceros giganteus*) | GenBank mitogenome accessions **MW802543–MW802577**; a 2026 preprint reports nine nuclear palaeogenomes | **Promising, but raw reads still need accession verification** | Published mitochondrial consensus sequences are available. The new preprint reports nuclear data, but the source page checked here did not expose a raw-read project accession. Do not treat consensus sequences as raw reads or use the new data until the repository records and sample metadata are verified. [mitogenome study](https://pmc.ncbi.nlm.nih.gov/articles/PMC8114472/), [2026 preprint record](https://labs.sciety.org/articles/by?article_doi=10.64898%2F2026.05.13.724764) |
| Saber-toothed cat (*Smilodon fatalis*) | Historical short gene sequences; a public ancient nuclear-read study exists for **S. populator**, a different species | **Do not substitute the other species** | The *S. populator* genome study is useful comparative evidence, but it cannot be relabeled as *S. fatalis*. *S. fatalis* remains out of model training until taxon-verified raw reads are found. [S. fatalis historical study](https://pmc.ncbi.nlm.nih.gov/articles/PMC50214/), [S. populator genome study](https://pmc.ncbi.nlm.nih.gov/articles/mid/EMS129480/) |

## Recommended research direction

### Pilot: mammoth reads, with a held-out individual

Start with woolly mammoth because public ancient read data and closely related elephant references are available. Build a reproducible pipeline that:

1. downloads a documented subset of public runs and records each accession, sample, library, and reference;
2. performs adapter/quality processing, read mapping, duplicate handling, and ancient-DNA damage summaries using established tools;
3. creates training targets from high-coverage data and simulates lower coverage only from the training individuals;
4. holds out whole individuals (not random bases or neighboring windows from the same individual) for evaluation;
5. compares a simple consensus / genotype-likelihood baseline, reference-based imputation where appropriate, and the neural model;
6. reports accuracy and uncertainty by coverage, base type, and read-end damage, with no species claim unless separately tested.

The first success criterion is to **beat a named baseline on held-out individuals** and reproduce the metric from a clean run. A target such as 99% is not appropriate until the task, test data, denominator, and baseline are defined and independently reproduced.

### Expand only after each taxon passes data checks

For every added species, store a source manifest with raw-read accessions, BioSamples, library type, specimen age/material, reference accession/version, license/availability, and reasons for inclusion or exclusion. Split by specimen and ideally by study/laboratory to reduce leakage. Preserve the raw-to-result commands and checksums so another person can repeat the analysis.

## Work completed in the first pilot

The first real-read pass uses ENA run **ERR5032110**, sample **SAMEA7589428**, labeled *Mammuthus sp. Krestovka*, from **PRJEB42269**. Its two public paired FASTQ files contain 847,218 reads per mate (151 bp each), or 255,859,836 sequenced base observations across both mates. A reproducible, dependency-free parser computes read count, read length, Phred+33 mean quality, ambiguous-base fraction, and SHA-256 for each input. The script is `scripts/analyze_mammoth_fastq.py`; the reported summary is in `public/data/mammoth-pilot.json`.

The specimen's age is not a single exact number: its Lower Olyorian deposit is dated to about **1.2–1.1 million years**, while the paper's mitochondrial-clock estimate is **1.65 million years** (95% HPD **1.25–2.08 million years**). These estimates use different methods; the paper notes both support an age greater than one million years. The sequence archive release date is not the specimen age. [Primary paper](https://doi.org/10.1038/s41586-021-03224-9).

This is an input-QC milestone only. No reads have yet been aligned, no damage profile or endogenous fraction has been measured, and these read totals are not genome coverage. The reads have not been used to train or validate the current sequence model. The selected sample is *Mammuthus* sp. Krestovka, so do not relabel it as *M. primigenius*. The cited study reports the Krestovka specimen among its Early Pleistocene mammoth samples; use its specimen-level age estimates and uncertainty rather than assigning an age from the run record alone. [ENA run](https://www.ebi.ac.uk/ena/browser/view/ERR5032110), [ENA sample](https://www.ebi.ac.uk/ena/browser/view/SAMEA7589428), [van der Valk et al. 2021](https://doi.org/10.1038/s41586-021-03224-9).

A separate tiny submitted BAM from **PRJEB122824** was checked and rejected as a damage-validation candidate: its sample metadata specified `complete-removal` damage treatment, and that BAM had no alignments on its listed mitochondrial contig. It was not used for any reported statistic. This is why the site uses raw FASTQ read QC for the first pilot and makes no claim of damaged-base correction.

## Next scientific milestone

Map a documented subset of Krestovka reads to an appropriate elephant/mammoth reference; quantify mapping quality, duplicate rate, endogenous fraction, breadth/depth, and terminal misincorporation with a validated ancient-DNA workflow; then compare a transparent consensus/genotype-likelihood baseline against the neural method. Build a held-out evaluation from different specimens, avoid splitting neighboring windows from one reference between train and test, and report uncertainty plus the exact denominator. Expand to another taxon only after its specimen/library metadata and raw reads pass the same checks.
