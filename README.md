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
2. Open **DNA Reconstruction** and download the included [woolly mammoth mitochondrial reference FASTA](public/examples/woolly-mammoth-NC_007596.2.fasta). It is the public GenBank reference **NC_007596.2**, not raw ancient reads. The same accession is part of the current reference training collection, so use it to demonstrate the interface, not as independent validation.
3. Upload that `.fasta` file. You can also paste a FASTA header and sequence into the text area.
4. Enter start position **500** and end position **549**, then click **Mask region**. These known bases will be hidden as `N`; the original letters stay in this browser session for checking.
5. Click **Run experimental baseline**. The CNN + BiGRU fills unknown positions. Optionally run **Compare with living-relative reference** as a separate baseline.
6. Open **Model Results**. It displays sequence composition and, for the masked positions, how many predictions match the known original letters. Clear the DNA input and the run-specific graph disappears.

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

The CNN + BiGRU was trained on nine mitochondrial reference sequences (151,340 bp total) using simulated `N` masks. In the deterministic held-out synthetic gap benchmark it recovered **34.26%** of 8,920 masked bases. This is modest and is not real ancient-read accuracy. The separate living-relative transfer baseline scored **79.67% overall** (48.75%–96.96% by taxon); it copies aligned letters and is not a neural prediction or an ancestral-state estimate.

The backend does not process raw FASTQ reads, detect post-mortem damage, correct known C→T substitutions, or identify species. The mammoth FASTQ pilot has input-quality summaries only. The project still needs specimen-level mapping, damage-aware analysis, and independent read/specimen holdouts before research-grade claims.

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

This compares the neural checkpoint, a local sequence-context baseline, and masked-input living-relative transfer across nine accession/header-verified taxa. The hidden positions are removed before relative-reference alignment. Read [`RESEARCH_DATA_AUDIT.md`](RESEARCH_DATA_AUDIT.md) and the Research Data page for source and readiness notes.

Raw FASTQ/BAM files are intentionally excluded from Git. The summary at `public/data/mammoth-pilot.json` can be reproduced with `python scripts/analyze_mammoth_fastq.py --download`.
