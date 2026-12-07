"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, BarChart3, Dna, RotateCcw } from "lucide-react";
import { WorkspaceShell } from "@/components/app/WorkspaceShell";

type ReconstructionOutput = {
  reconstructedSequence: string;
  totalRepairedBases: number;
  overallConfidence: number | null;
  outputNote: string;
};

type ReferenceCandidate = {
  candidateSequence: string;
  livingRelative: string;
  referenceAccession: string;
  alignmentCoveragePercent: number;
  alignmentIdentityPercent: number;
  basesTransferred: number;
  neuralFallbackPositions?: number[];
  unresolvedPositions: number[];
  note: string;
};

type SavedRun = {
  sequence: string;
  neural?: ReconstructionOutput;
  reference?: ReferenceCandidate;
  maskedTruth?: Array<{ index: number; base: string }>;
  updatedAt: string;
};

const STORAGE_KEY = "paleogenome-current-run";
const BASES = [
  { key: "A", label: "Adenine", color: "bg-emerald-500" },
  { key: "C", label: "Cytosine", color: "bg-blue-500" },
  { key: "G", label: "Guanine", color: "bg-amber-500" },
  { key: "T", label: "Thymine", color: "bg-rose-500" },
  { key: "N", label: "Unknown / ambiguous", color: "bg-slate-400" },
] as const;

function readSavedRun(): SavedRun | null {
  try {
    const value = window.sessionStorage.getItem(STORAGE_KEY);
    if (!value) return null;
    const parsed = JSON.parse(value) as SavedRun;
    if (typeof parsed.sequence !== "string" || (!parsed.neural && !parsed.reference)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function composition(sequence: string) {
  const counts: Record<(typeof BASES)[number]["key"], number> = { A: 0, C: 0, G: 0, T: 0, N: 0 };
  for (const raw of sequence.toUpperCase()) {
    const base = raw as keyof typeof counts;
    if (base in counts && base !== "N") counts[base] += 1;
    else counts.N += 1;
  }
  return counts;
}

function CompositionBar({ label, sequence }: { label: string; sequence: string }) {
  const counts = composition(sequence);
  const length = Math.max(sequence.length, 1);
  return (
    <div className="grid gap-2 sm:grid-cols-[190px_minmax(0,1fr)] sm:items-center">
      <div>
        <p className="text-sm font-semibold text-slate-900">{label}</p>
        <p className="text-xs text-slate-500">{sequence.length.toLocaleString()} bases</p>
      </div>
      <div>
        <div role="img" aria-label={`${label} nucleotide composition`} className="flex h-7 overflow-hidden rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200">
          {BASES.map(({ key, label: baseLabel, color }) => counts[key] > 0 && (
            <span key={key} title={`${baseLabel}: ${counts[key].toLocaleString()} (${(counts[key] / length * 100).toFixed(1)}%)`} className={`${color} h-full`} style={{ width: `${counts[key] / length * 100}%` }} />
          ))}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] tabular-nums text-slate-600">
          {BASES.map(({ key, label: baseLabel }) => <span key={key}>{key} {counts[key].toLocaleString()} <span className="text-slate-400">({(counts[key] / length * 100).toFixed(1)}%)</span></span>)}
        </div>
      </div>
    </div>
  );
}

function maskedBaseScore(sequence: string | undefined, truth: Array<{ index: number; base: string }>) {
  if (!sequence || !truth.length) return null;
  const correct = truth.reduce((count, item) => count + (sequence[item.index]?.toUpperCase() === item.base ? 1 : 0), 0);
  return { correct, total: truth.length, percent: correct / truth.length * 100 };
}

function AccuracyBar({ label, score }: { label: string; score: { correct: number; total: number; percent: number } | null }) {
  if (!score) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-[190px_minmax(0,1fr)_100px] sm:items-center">
      <p className="text-sm font-semibold text-slate-900">{label}</p>
      <div className="h-3 overflow-hidden rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200" role="img" aria-label={`${label}: ${score.percent.toFixed(1)} percent correct on hidden known bases`}>
        <div className="h-full rounded-full bg-teal-700" style={{ width: `${score.percent}%` }} />
      </div>
      <p className="font-mono text-sm font-semibold tabular-nums text-slate-900">{score.percent.toFixed(1)}%</p>
      <p className="text-xs text-slate-500 sm:col-start-2">{score.correct} of {score.total} hidden bases matched</p>
    </div>
  );
}

export default function ModelResultsPage() {
  const [run, setRun] = useState<SavedRun | null>(null);
  const refresh = useCallback(() => setRun(readSavedRun()), []);

  useEffect(() => {
    refresh();
    window.addEventListener("paleogenome-run-updated", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.removeEventListener("paleogenome-run-updated", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [refresh]);

  function clearComparison() {
    window.sessionStorage.removeItem(STORAGE_KEY);
    setRun(null);
    window.dispatchEvent(new Event("paleogenome-run-updated"));
  }

  const input = run?.sequence ?? "";
  const neuralSequence = run?.neural?.reconstructedSequence;
  const relativeSequence = run?.reference?.candidateSequence;
  const maskedTruth = run?.maskedTruth ?? [];
  const neuralScore = maskedBaseScore(neuralSequence, maskedTruth);
  const referenceScore = maskedBaseScore(relativeSequence, maskedTruth);

  return (
    <WorkspaceShell active="/results">
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-800">Run-specific comparison</p>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Model results</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-700">This page compares the sequence you just ran with the outputs produced for it. It stays empty until a run completes, and it does not label sequence similarity as accuracy.</p>
          </div>
          {run && <button type="button" onClick={clearComparison} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RotateCcw className="h-4 w-4" /> Clear comparison</button>}
        </header>

        {!run ? (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center shadow-sm">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-teal-50 text-teal-800"><BarChart3 className="h-6 w-6" /></div>
            <h2 className="mt-4 text-lg font-semibold text-slate-950">No run to compare yet</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">Load your sequence in DNA Reconstruction and run the neural model or the living-relative comparison. The graph will use that run’s input and output.</p>
            <Link href="/reconstruct" className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900"><Dna className="h-4 w-4" /> Open DNA workspace <ArrowRight className="h-4 w-4" /></Link>
          </section>
        ) : (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-800">Your sequence · {input.length.toLocaleString()} bases</p>
                  <h2 className="mt-1 text-xl font-semibold text-slate-950">Nucleotide composition comparison</h2>
                  <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Each bar shows A, C, G, T, and unknown/ambiguous bases in the submitted sequence and available output. This is a composition view; without known ground truth, it cannot measure which predicted bases are correct.</p>
                </div>
                <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">Not an accuracy graph</span>
              </div>

              <div className="mt-6 space-y-6">
                <CompositionBar label="Input sequence" sequence={input} />
                {neuralSequence && <CompositionBar label="CNN + BiGRU output" sequence={neuralSequence} />}
                {relativeSequence && <CompositionBar label={`Reference-first hybrid · ${run.reference?.livingRelative ?? "reference"}`} sequence={relativeSequence} />}
              </div>

              <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
                {BASES.map(({ key, label, color }) => <span key={key} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${color}`} />{key} · {label}</span>)}
              </div>
            </section>

            <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="border-b border-slate-200 pb-4">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-800">Known-base check for this run</p>
                <h2 className="mt-1 text-xl font-semibold text-slate-950">Recovery on deliberately hidden bases</h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">This score is calculated only where you hid known A/C/G/T bases. The original letters are retained in this browser session as the check. It is a masking experiment on your input, not accuracy on naturally missing ancient DNA.</p>
              </div>
              {maskedTruth.length ? (
                <div className="mt-5 space-y-5">
                  <AccuracyBar label="CNN + BiGRU" score={neuralScore} />
                  <AccuracyBar label="Reference-first hybrid" score={referenceScore} />
                </div>
              ) : (
                <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                  No known bases were deliberately hidden in this run, so a recovery score cannot be calculated. In DNA Reconstruction, select an A/C/G/T region, click <strong>Mask region</strong>, then rerun. Natural N positions stay unscored because their original bases are unknown.
                </div>
              )}
            </section>

            <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Run summary">
              <SummaryCard label="Input length" value={`${input.length.toLocaleString()} bp`} />
              {run.neural && <SummaryCard label="Neural output filled" value={`${run.neural.totalRepairedBases.toLocaleString()} bases`} detail="Confidence is uncalibrated, not accuracy." />}
              {run.reference && <SummaryCard label="Relative bases copied" value={`${run.reference.basesTransferred.toLocaleString()} bases`} detail={`${(run.reference.neuralFallbackPositions?.length ?? 0).toLocaleString()} neural fallback · ${run.reference.unresolvedPositions.length.toLocaleString()} unresolved`} />}
              {run.reference && <SummaryCard label="Reference used" value={run.reference.referenceAccession} detail={`${run.reference.livingRelative} · identity ${run.reference.alignmentIdentityPercent.toFixed(1)}%`} />}
            </section>

            <p className="mt-5 text-xs leading-5 text-slate-600">This comparison is stored only in this browser tab’s session. Clear the DNA input or edit/load another sequence to remove it. Reference-aligned bases are copied; unresolved positions use an unvalidated neural fallback. Neither output is an ancestral-state prediction.</p>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}

function SummaryCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 break-words font-mono text-lg font-semibold tabular-nums text-slate-950">{value}</p>{detail && <p className="mt-1 text-xs leading-5 text-slate-600">{detail}</p>}</article>;
}
