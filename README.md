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
2. Open **DNA Reconstruction**. For real archived reads, click **Load real ancient-read example** or download [the 25-read Krestovka mammoth FASTA](public/examples/krestovka-ancient-read-sample.fasta). These are read sequences from ENA run [ERR5032110](https://www.ebi.ac.uk/ena/browser/view/ERR5032110), sample SAMEA7589428; the excerpt contains 25 reads of 151 bases each. The published Krestovka library was UDG-treated, which reduces typical deamination. The FASTA excerpt omits FASTQ quality scores, and the current model does not detect or correct ancient-DNA damage. Use it to inspect real read input or demonstrate the masking workflow, not as proof of real-read reconstruction accuracy. The full paired FASTQ run is not included in the website.
3. To demonstrate the reference-comparison workflow, use the included [woolly mammoth mitochondrial reference FASTA](public/examples/woolly-mammoth-NC_007596.2.fasta). It is the public GenBank reference **NC_007596.2**, not raw ancient reads. The same accession is part of the current reference training collection, so use it to demonstrate the interface, not as independent validation.
4. Upload the chosen `.fasta` file. You can also paste a FASTA header and sequence into the text area.
5. For the 16,569-base practice reference, enter start position **500** and end position **549**, then click **Mask region**. These known bases will be hidden as `N`; the original letters stay in this browser session for checking. For the 151-base ancient reads, select one read and use smaller coordinates within its length.
6. Click **Run experimental baseline** to see the CNN + BiGRU output. On the mammoth mitochondrial reference, you can also select **Woolly Mammoth** and click **Run reference-first hybrid**. That method copies aligned bases from the Asian-elephant mitochondrial reference and uses the neural model only where alignment cannot supply a base; it is not a damage-correction method.
7. Open **Model Results**. It compares the outputs and counts matches only at bases you deliberately hid. This is a controlled masking workflow demonstration, not independent validation or accuracy on naturally damaged reads. Clear the DNA input and the run-specific graph disappears.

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

The CNN + BiGRU was trained on nine accession/header-verified mitochondrial reference sequences (151,340 bp total) using simulated `N` masks; no raw ancient reads were used for training. In the deterministic held-out synthetic gap benchmark it recovered **34.26%** of 8,920 masked bases. A corrected bidirectional local-context baseline scored **32.39%**. Living-relative transfer scored **79.02% overall** (43.94%–96.96% by taxon); the reference-first hybrid scored **81.50%** (54.90%–96.96% by taxon) by using that transfer first and neural guesses only where alignment could not supply a base. These are simulated gaps in held-out regions of the same accession records, not independent specimens or real ancient-read accuracy. The higher comparative scores mostly reflect copying homologous bases and cannot recover extinct-specific variants.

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

This compares the neural checkpoint, a local sequence-context baseline, and masked-input living-relative transfer across nine accession/header-verified taxa. The hidden positions are removed before relative-reference alignment. Read [`RESEARCH_DATA_AUDIT.md`](RESEARCH_DATA_AUDIT.md) and the Research Data page for source and readiness notes.

Raw FASTQ/BAM files are intentionally excluded from Git. The summary at `public/data/mammoth-pilot.json` can be reproduced with `python scripts/analyze_mammoth_fastq.py --download`.
