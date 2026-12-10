# PaleoGenome

PaleoGenome is a full-stack college research prototype for exploring ancient mitochondrial DNA references, simulated missing-base recovery, and evidence limits. It is not a validated ancient-DNA reconstruction product.

## What works in the demo

- Next.js frontend with Home, Project, DNA Reconstruction, Model Results, and Research Data pages.
- Python FastAPI backend with a trained CNN + BiGRU base-filling checkpoint and a separate living-relative sequence-transfer method.
- Nine accession/header-verified extinct/relative mitochondrial reference pairs.
- Per-run result graphs. Deliberately masked known bases can be checked against their saved original letters; natural unknown `N` bases are never presented as scored truth.
- Research page auditing ten taxa, with the current readiness and exclusions explained there.

## Demo it for a lecturer

1. Start the website and Python service using the local instructions below.
2. Open **DNA Reconstruction** and click **Load 500 bp mammoth demo**. This loads the first 500 bases of the public woolly mammoth mitochondrial reference **NC_007596.2**. It automatically hides 20 known bases at positions 41–60. This short extract is reference data, not a raw ancient read.
3. Click **Run experimental baseline**. The browser sends the masked sequence to the Python inference service. The CNN + BiGRU predicts bases at the hidden positions.
4. Open **Model Results**. The per-run percentage is the exact matches among the 20 positions hidden in this demo. It will change for a different input or mask. It is not accuracy on naturally damaged ancient reads.
5. To inspect real archive reads, upload the [25-read Krestovka mammoth FASTA](public/examples/krestovka-ancient-read-sample.fasta). The excerpt contains 25 reads of 151 bases from ENA run [ERR5032110](https://www.ebi.ac.uk/ena/browser/view/ERR5032110), sample SAMEA7589428. Its FASTA omits quality scores; the current model does not detect or correct ancient-DNA damage, and these reads have not been used to validate the model. The full paired FASTQ run is not included in the website.

The per-run masked-base score is a controlled masking result on the selected sequence. It is not accuracy on naturally damaged or missing ancient DNA. Natural `N` positions have no known truth and are excluded from scoring.

## Run locally

Use one terminal for the frontend:

```powershell
npm install
npm run dev
```

Use a second terminal for the backend:

```powershell
python -m pip install -r backend/requirements.txt
python -m uvicorn server:app --app-dir backend --host 127.0.0.1 --port 8000
```

Open [http://localhost:3000](http://localhost:3000). On localhost the frontend connects to the service at port 8000. To use another service address, set `NEXT_PUBLIC_RECONSTRUCTION_API_URL` before building the frontend.

## Current model evidence and limits

The CNN + BiGRU was trained on nine accession/header-verified mitochondrial reference sequences (151,340 bp total) using simulated `N` masks; no raw ancient reads were used for training. The benchmark was rerun on **2026-12-11** with the current checkpoint. It recovered **3,056 / 8,920 (34.26%)** known bases in held-out synthetic gaps. A simple sequence-context baseline recovered **2,889 / 8,920 (32.39%)**. The held-out regions come from the same nine reference records, not separate specimens. These figures measure simulated gap filling, not repair accuracy on real ancient reads. A separate short run on the 500 bp mammoth demo gets its own score on the 20 bases hidden for that run; it is not the same benchmark.

The backend does not process raw FASTQ reads, detect post-mortem damage, correct known C→T substitutions, or identify species. The mammoth FASTQ pilot has input-quality summaries only. Centering the CNN window did not improve the held-out masked-base score, so the checkpoint and its baseline score were left intact. Full-length relative alignment uses chained exact anchors with bounded local alignment to avoid quadratic full-genome alignment costs on a small service. The project still needs specimen-level mapping, damage-aware analysis, and independent read/specimen holdouts before research-grade claims.

## Publish the frontend and backend

The frontend can deploy on Vercel from the GitHub repository. The Python service is configured as a separate Render Docker web service in [`render.yaml`](render.yaml). Deploy the backend first, then set this Vercel environment variable to the Render service URL and redeploy the frontend:

```text
NEXT_PUBLIC_RECONSTRUCTION_API_URL=https://<your-render-service>.onrender.com
```

The Render configuration allows the current site origin `https://paleogenome.vercel.app`. If the Vercel domain changes, update `PALEOGENOME_CORS_ORIGINS` on Render to the exact production origin.

The included Render plan is free for a lecture/demo deployment. Free services sleep after 15 minutes idle and can take about a minute to wake; they are not intended for production. The API has a basic per-process request limit and 25,000-base input cap, but it has no user authentication and is not hardened for unrestricted public traffic. Do not submit personal or confidential genetic data. A public deployment should be treated as an experimental demo, not a service for real research samples.

## Reproduce the benchmark

```powershell
python scripts/benchmark_mitochondrial_imputation.py
```

This compares the current neural checkpoint and a simple sequence-context baseline across nine accession/header-verified taxa. Read [`RESEARCH_DATA_AUDIT.md`](RESEARCH_DATA_AUDIT.md) and the Research Data page for source and readiness notes.

Raw FASTQ/BAM files are intentionally excluded from Git. The summary at `public/data/mammoth-pilot.json` can be reproduced with `python scripts/analyze_mammoth_fastq.py --download`.
