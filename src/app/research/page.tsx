import Link from "next/link";
import { ArrowUpRight, CheckCircle2, CircleDashed, Dna, ExternalLink } from "lucide-react";
import { WorkspaceShell } from "@/components/app/WorkspaceShell";
import pilot from "../../../public/data/mammoth-pilot.json";
import benchmark from "../../../public/data/imputation-benchmark.json";

const taxa = [
  { name: "Woolly mammoth", latin: "Mammuthus spp.", source: "PRJEB42269", href: "https://www.ebi.ac.uk/ena/browser/view/PRJEB42269", status: "Pilot reads summarized", tone: "ready", note: "Raw Krestovka paired reads are summarized below. This is input QC, not a reconstruction benchmark." },
  { name: "Woolly rhinoceros", latin: "Coelodonta antiquitatis", source: "PRJEB35556", href: "https://www.ebi.ac.uk/ena/browser/view/PRJEB35556", status: "Candidate data; verify sample metadata", tone: "review", note: "Confirm raw-read availability, specimen age, library treatment, and reference before analysis." },
  { name: "Cave bear", latin: "Ursus spelaeus complex", source: "PRJEB27491", href: "https://www.ebi.ac.uk/ena/browser/view/PRJEB27491", status: "Candidate data; review lineages", tone: "review", note: "Keep cave-bear lineages and individual specimens distinct in evaluation splits." },
  { name: "Passenger pigeon", latin: "Ectopistes migratorius", source: "PRJNA381231", href: "https://www.ncbi.nlm.nih.gov/bioproject/PRJNA381231", status: "Candidate reads; separate sample ages", tone: "review", note: "Historical museum tissue and subfossil material must not be pooled as equivalent." },
  { name: "Steller’s sea cow", latin: "Hydrodamalis gigas", source: "PRJNA484555", href: "https://www.ncbi.nlm.nih.gov/bioproject/PRJNA484555", status: "Candidate reads; review references", tone: "review", note: "Published ancient libraries are a lead; assess each library and mapping reference." },
  { name: "Dodo", latin: "Raphus cucullatus", source: "NC_031864.1", href: "https://www.ncbi.nlm.nih.gov/nuccore/NC_031864.1", status: "Reference only in this audit", tone: "limited", note: "A mitochondrial reference is not a set of raw ancient reads; exclude from read-level training for now." },
  { name: "Quagga", latin: "Equus quagga quagga", source: "PRJEB7446", href: "https://www.ebi.ac.uk/ena/browser/view/PRJEB7446", status: "Candidate museum reads", tone: "review", note: "Treat it as a plains-zebra subspecies and split evaluation by specimen." },
  { name: "Thylacine", latin: "Thylacinus cynocephalus", source: "PRJNA416386", href: "https://www.ncbi.nlm.nih.gov/bioproject/PRJNA416386", status: "Candidate data; separate DNA from RNA", tone: "review", note: "Only taxon-verified DNA libraries belong in a DNA reconstruction benchmark." },
  { name: "Giant Irish elk", latin: "Megaloceros giganteus", source: "MW802543–MW802577", href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8114472/", status: "Mitogenome records; raw-read link unverified", tone: "limited", note: "Consensus sequences can support comparisons, but are not raw reads for training or evaluation." },
  { name: "Saber-toothed cat", latin: "Smilodon fatalis", source: "No verified raw-read accession", href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC50214/", status: "Not ready for read-level analysis", tone: "limited", note: "Do not substitute S. populator data for S. fatalis." },
];

const format = (value: number) => new Intl.NumberFormat("en-US").format(value);

export default function ResearchDataPage() {
  const file1 = pilot.files[0];
  const file2 = pilot.files[1];
  return (
    <WorkspaceShell active="/research">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8 sm:py-12">
        <header className="mb-8 border-b border-slate-200 pb-6">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-800">Evidence and data readiness</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Research data, with limits made visible</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-700 sm:text-base">
            The site features ten extinct animals. The current model was trained on nine verified mitochondrial reference sequences. A species shown on the website is not automatically part of the model or supported by ancient read data.
          </p>
        </header>

        <section aria-labelledby="benchmark-title" className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="border-b border-slate-200 pb-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-800">Fixed held-out benchmark · rerun {benchmark.generatedAt}</p>
            <h2 id="benchmark-title" className="mt-1 text-2xl font-semibold text-slate-950">CNN + BiGRU synthetic-gap benchmark</h2>
            <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">The 34.26% below is the checkpoint’s fixed score across 8,920 known bases hidden in contiguous 20-base gaps from nine mitochondrial reference records. It does not change when you run the 500 bp demo; that run’s separate score is on Model Results. This is a simulated-mask check, not a test on independent specimens or naturally damaged ancient reads.</p>
          </div>
          <dl className="mt-5 grid gap-3 sm:grid-cols-2">
            <BenchmarkMetric label="Fixed benchmark · CNN + BiGRU" value={`${(benchmark.overall.neural.accuracy * 100).toFixed(2)}%`} detail={`${format(benchmark.overall.neural.correct)} / ${format(benchmark.overall.neural.evaluated)} synthetic gaps matched`} />
            <BenchmarkMetric label="Fixed benchmark · sequence-context baseline" value={`${(benchmark.overall.same_reference_context.accuracy * 100).toFixed(2)}%`} detail={`${format(benchmark.overall.same_reference_context.correct)} / ${format(benchmark.overall.same_reference_context.evaluated)} synthetic gaps matched`} />
          </dl>
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950"><strong>How this differs from Model Results:</strong> this page shows a fixed benchmark across nine reference records. Model Results shows the separate score for the sequence and positions you masked in your current browser session. Neither score is accuracy on naturally damaged ancient DNA.</p>
          <div className="mt-5 border-t border-slate-200 pt-5">
            <h3 className="text-base font-semibold text-slate-950">Fixed benchmark by reference · CNN + BiGRU</h3>
            <p className="mt-1 text-sm leading-6 text-slate-600">These percentages are benchmark scores for simulated gaps, grouped by reference; they are not the score for your current run.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(benchmark.bySpecies).map(([id, item]) => {
                const score = item.methods.neural;
                return <article key={id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-semibold text-slate-900">{item.commonName}</h4><span className="font-mono text-sm font-bold tabular-nums text-teal-900">{(score.accuracy * 100).toFixed(1)}%</span></div>
                  <p className="mt-1 text-xs text-slate-600">{format(score.correct)} / {format(score.evaluated)} hidden bases matched</p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-teal-700" style={{ width: `${score.accuracy * 100}%` }} /></div>
                </article>;
              })}
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-600">These are base-filling scores grouped by reference label. The model does not classify which species an unknown sequence belongs to. The site’s saber-toothed cat entry is not in this nine-reference benchmark.</p>
          </div>
        </section>

        <section aria-labelledby="pilot-title" className="mb-8 rounded-2xl border border-teal-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-900"><CheckCircle2 className="h-4 w-4" /> REAL PUBLIC RAW READS · INPUT QC COMPLETE</p>
              <h2 id="pilot-title" className="mt-3 text-2xl font-semibold text-slate-950">Mammoth read pilot · Krestovka</h2>
              <p className="mt-1 text-sm text-slate-600">{pilot.sampleLabel} · run {pilot.runAccession} · ENA project {pilot.projectAccession}</p>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700"><strong>Estimated specimen age:</strong> Lower Olyorian geological dating, about {pilot.specimenAge.geologicalDepositEstimateMa} million years; the study’s mitochondrial clock estimate is {pilot.specimenAge.mitochondrialClockEstimateMa} million years (95% HPD {pilot.specimenAge.mitochondrialClock95PercentHPDMa} million years). These are different estimates for the fossil specimen, not the sequencing file. <a className="font-semibold text-teal-800 underline underline-offset-2" href="https://doi.org/10.1038/s41586-021-03224-9" target="_blank" rel="noreferrer">Published study</a>.</p>
            </div>
            <a href="https://www.ebi.ac.uk/ena/browser/view/ERR5032110" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
              Open ENA record <ExternalLink className="h-4 w-4" />
            </a>
          </div>
          <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <PilotMetric label="Paired reads" value={`${format(pilot.pairedReadPairs)} pairs`} />
            <PilotMetric label="Raw read bases" value={`${format(pilot.totalReadPairsBases)} bp`} />
            <PilotMetric label="Read length" value={`${file1.meanReadLengthBp} bp per mate`} />
            <PilotMetric label="Mean base quality" value={`R1 ${file1.meanPhred33Quality} · R2 ${file2.meanPhred33Quality} Phred`} />
          </dl>
          <div className="mt-5 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-semibold text-slate-950">What was done</h3>
              <p className="mt-2 text-sm leading-6 text-slate-700">A reproducible streaming pass over the public ENA FASTQ files counted reads, bases, read lengths, ambiguous N bases, and Phred+33 quality. It also records SHA-256 checksums for the exact inputs. This is real archived sequence data; the current model was not trained or validated on these reads.</p>
              <p className="mt-3 text-xs leading-5 text-slate-600">R1: {file1.readCount.toLocaleString()} reads · R2: {file2.readCount.toLocaleString()} reads · all reads are 151 bp in this run.</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <h3 className="text-sm font-semibold text-amber-950">What this does not show</h3>
              <p className="mt-2 text-sm leading-6 text-amber-950">No read mapping, ancient-DNA damage profile, missing-base reconstruction, species classifier, or model accuracy has been calculated from this run yet. These read counts are not genome coverage.</p>
            </div>
          </div>
          <details className="mt-4 rounded-xl border border-slate-200 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-900">Reproducibility and sources</summary>
            <p className="mt-3 text-sm leading-6 text-slate-700">From the project folder, run <code className="rounded bg-slate-100 px-1.5 py-0.5">python scripts/analyze_mammoth_fastq.py --download</code> to fetch both ENA FASTQ files and regenerate the report. The large raw files stay out of the site bundle; the report is saved at <code className="rounded bg-slate-100 px-1.5 py-0.5">public/data/mammoth-pilot.json</code>.</p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {pilot.sources.map((source) => <a key={source.label} href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-teal-800 underline underline-offset-2">{source.label}<ArrowUpRight className="h-3.5 w-3.5" /></a>)}
            </div>
            <div className="mt-4 grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
              {pilot.files.map((file) => <p key={file.file} className="break-all"><strong>{file.file} SHA-256:</strong> {file.sha256}</p>)}
            </div>
          </details>
        </section>

        <section aria-labelledby="taxa-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-5">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-800">Ten taxa · data readiness audit</p>
            <h2 id="taxa-title" className="mt-1 text-2xl font-semibold text-slate-950">Where each species stands</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">A linked accession is a lead, not proof that the records are interchangeable, authentic for every task, or ready to train a model. Each specimen and library still needs its own metadata and quality checks.</p>
          </div>
          <div className="grid gap-3">
            {taxa.map((taxon) => (
              <article key={taxon.name} className="grid gap-3 rounded-xl border border-slate-200 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                <div>
                  <h3 className="font-semibold text-slate-950">{taxon.name} <span className="ml-1 text-sm font-normal italic text-slate-600">{taxon.latin}</span></h3>
                  <p className="mt-1 text-sm leading-5 text-slate-700">{taxon.note}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 md:justify-end">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${taxon.tone === "ready" ? "bg-teal-100 text-teal-900" : taxon.tone === "review" ? "bg-sky-50 text-sky-900" : "bg-amber-50 text-amber-900"}`}>
                    {taxon.tone === "ready" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleDashed className="h-3.5 w-3.5" />}{taxon.status}
                  </span>
                  <a href={taxon.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 underline underline-offset-2">{taxon.source}<ExternalLink className="h-3 w-3" /></a>
                </div>
              </article>
            ))}
          </div>
          <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
            <p className="font-semibold text-slate-900">Research milestone before model claims</p>
            <p className="mt-1">Next, map reads to a documented close reference, inspect mapping quality and post-mortem damage, build a simple baseline, and hold out whole specimens. Only then compare the neural model with the baseline on positions whose truth is independently known.</p>
          </div>
        </section>

        <p className="mt-6 text-xs leading-5 text-slate-600"><Dna className="mr-1 inline h-3.5 w-3.5" />This is a research prototype. Its current neural sequence completion was trained on simulated masks over reference sequences; it is not trained on these raw reads.</p>
      </div>
    </WorkspaceShell>
  );
}

function PilotMetric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-4"><dt className="text-xs font-medium uppercase tracking-wide text-slate-600">{label}</dt><dd className="mt-2 break-words font-mono text-lg font-semibold text-slate-950">{value}</dd></div>;
}

function BenchmarkMetric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="rounded-xl border border-slate-200 bg-slate-50 p-4"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">{label}</dt><dd className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-950">{value}</dd><p className="mt-1 text-xs leading-5 text-slate-600">{detail}</p></div>;
}
