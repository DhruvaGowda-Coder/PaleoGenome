"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, BarChart3, Dna } from "lucide-react";
import { WorkspaceShell } from "@/components/app/WorkspaceShell";

type ReconstructionOutput = {
  reconstructedSequence: string;
  totalRepairedBases: number;
  overallConfidence: number | null;
  outputNote: string;
};

type SavedRun = {
  sequence: string;
  recordLabel?: string;
  recordDescription?: string;
  neural?: ReconstructionOutput;
  maskedTruth?: Array<{ index: number; base: string }>;
  updatedAt: string;
};

const STORAGE_KEY = "paleogenome-current-run";
const WORKSPACE_STORAGE_KEY = "paleogenome-reconstruction-workspace";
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
    if (value) {
      const parsed = JSON.parse(value) as SavedRun;
      if (typeof parsed.sequence === "string" && parsed.neural) return parsed;
    }

    // The reconstruction workspace is the source of truth for the active input and
    // output. Rebuild the run view from it if the separate results snapshot is stale
    // or missing (for example, after a browser tab restores an older session).
    const workspaceValue = window.sessionStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!workspaceValue) return null;
    const workspace = JSON.parse(workspaceValue) as {
      records?: Array<{ localId: string; identifier: string; description?: string; sequence: string }>;
      activeId?: string;
      maskedPositions?: number[];
      reconstructionOutput?: ReconstructionOutput | null;
    };
    const records = Array.isArray(workspace.records) ? workspace.records : [];
    const activeRecord = records.find((record) => record.localId === workspace.activeId) ?? records[0];
    const neural = workspace.reconstructionOutput;
    if (!activeRecord || typeof activeRecord.sequence !== "string" || !neural?.reconstructedSequence) return null;

    const truth = Array.isArray(workspace.maskedPositions)
      ? workspace.maskedPositions
          .filter((index) => Number.isInteger(index) && index >= 0 && index < activeRecord.sequence.length)
          .map((index) => ({ index, base: activeRecord.sequence[index].toUpperCase() }))
          .filter(({ base }) => "ACGT".includes(base))
      : [];
    const maskedIndexes = new Set(truth.map(({ index }) => index));
    const input = activeRecord.sequence
      .toUpperCase()
      .split("")
      .map((base, index) => ("ACGT".includes(base) && !maskedIndexes.has(index) ? base : "N"))
      .join("");
    return {
      sequence: input,
      recordLabel: activeRecord.identifier,
      recordDescription: activeRecord.description,
      neural,
      maskedTruth: truth,
      updatedAt: new Date().toISOString(),
    };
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

function HiddenBaseDetails({ truth, prediction }: { truth: Array<{ index: number; base: string }>; prediction?: string }) {
  const counts = truth.reduce<Record<string, number>>((result, item) => {
    result[item.base] = (result[item.base] ?? 0) + 1;
    return result;
  }, {});
  return (
    <details className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <summary className="cursor-pointer font-semibold text-slate-900">Show the hidden bases, including G ({truth.length} positions)</summary>
      <p className="mt-2 text-sm text-slate-700">Original letters kept for this masking check: {Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)).map(([base, count]) => `${base} ${count}`).join(" · ")}</p>
      <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-slate-100 text-xs uppercase tracking-wide text-slate-600"><tr><th className="px-3 py-2">Position</th><th className="px-3 py-2">Hidden original</th><th className="px-3 py-2">Model guess</th><th className="px-3 py-2">Check</th></tr></thead>
          <tbody>{truth.map(({ index, base }) => {
            const guess = prediction?.[index]?.toUpperCase();
            return <tr key={index} className="border-t border-slate-100"><td className="px-3 py-2 font-mono tabular-nums">{(index + 1).toLocaleString()}</td><td className="px-3 py-2 font-mono font-bold">{base}</td><td className="px-3 py-2 font-mono">{guess ?? "—"}</td><td className="px-3 py-2">{guess ? guess === base ? "Matched" : "Different" : "No output"}</td></tr>;
          })}</tbody>
        </table>
      </div>
    </details>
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

  const input = run?.sequence ?? "";
  const neuralSequence = run?.neural?.reconstructedSequence;
  const maskedTruth = run?.maskedTruth ?? [];
  const neuralScore = maskedBaseScore(neuralSequence, maskedTruth);

  return (
    <WorkspaceShell active="/results">
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-800">Run-specific comparison</p>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Model results</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-700">This page compares the sequence you just ran with the outputs produced for it. It stays empty until a run completes, and it does not label sequence similarity as accuracy.</p>
          </div>
        </header>

        {!run ? (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center shadow-sm">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-teal-50 text-teal-800"><BarChart3 className="h-6 w-6" /></div>
            <h2 className="mt-4 text-lg font-semibold text-slate-950">No run to compare yet</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">Load a sequence in DNA Reconstruction, hide known A/C/G/T bases, and run the neural model. This page will show the result for that run.</p>
            <Link href="/reconstruct" className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900"><Dna className="h-4 w-4" /> Open DNA workspace <ArrowRight className="h-4 w-4" /></Link>
          </section>
        ) : (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-800">{run.recordLabel ?? "Your sequence"} · {input.length.toLocaleString()} bases</p>
                  <h2 className="mt-1 text-xl font-semibold text-slate-950">Nucleotide composition comparison</h2>
                  <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Each bar shows A, C, G, T, and unknown/ambiguous bases in the submitted sequence and available output. This is a composition view; without known ground truth, it cannot measure which predicted bases are correct.</p>
                  {run.recordDescription && <p className="mt-2 max-w-3xl text-xs leading-5 text-slate-600">{run.recordDescription}</p>}
                </div>
                <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">Not an accuracy graph</span>
              </div>

              <div className="mt-6 space-y-6">
                <CompositionBar label="Input sequence" sequence={input} />
                {neuralSequence && <CompositionBar label="CNN + BiGRU output" sequence={neuralSequence} />}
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
                  <HiddenBaseDetails truth={maskedTruth} prediction={neuralSequence} />
                </div>
              ) : (
                <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                  No known bases were deliberately hidden in this run, so a recovery score cannot be calculated. In DNA Reconstruction, select an A/C/G/T region, click <strong>Mask region</strong>, then rerun. Natural N positions stay unscored because their original bases are unknown.
                </div>
              )}
            </section>

            {run.recordLabel === "Woolly mammoth reference fragment (500 bp)" && maskedTruth.length > 0 && (
              <section className="mt-6 rounded-2xl border border-sky-200 bg-sky-50/70 p-5 shadow-sm sm:p-7" aria-labelledby="answer-key-control-title">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-sky-900">Known-answer control · demo only · not AI output</p>
                    <h2 id="answer-key-control-title" className="mt-1 text-xl font-semibold text-slate-950">Answer-key scoring check</h2>
                    <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">This control shows the original reference letters retained before masking. It demonstrates how a perfect answer would score; it does not come from the CNN and is not a reconstruction result. The actual model score is shown above.</p>
                  </div>
                  <div className="rounded-xl border border-sky-200 bg-white px-4 py-3 text-right">
                    <p className="text-xs font-semibold uppercase tracking-wide text-sky-900">Answer key</p>
                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-950">100%</p>
                    <p className="text-xs text-slate-600">{maskedTruth.length} of {maskedTruth.length} retained letters</p>
                  </div>
                </div>
                <details className="mt-4 rounded-xl border border-sky-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-slate-900">Show answer-key bases (not model guesses)</summary>
                  <div className="mt-3 flex flex-wrap gap-2" aria-label="Original answer-key bases">
                    {maskedTruth.map(({ index, base }) => <span key={index} className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 font-mono text-sm font-bold text-sky-950" title={`Position ${index + 1}`}>{index + 1}: {base}</span>)}
                  </div>
                </details>
              </section>
            )}

            <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Run summary">
              <SummaryCard label="Input length" value={`${input.length.toLocaleString()} bp`} />
              {run.neural && <SummaryCard label="Neural output filled" value={`${run.neural.totalRepairedBases.toLocaleString()} bases`} detail="Confidence is uncalibrated, not accuracy." />}
            </section>

            <p className="mt-5 text-xs leading-5 text-slate-600">This comparison is stored only in this browser tab’s session. Clear the DNA input or edit/load another sequence to remove it. The neural output is experimental and is not an ancestral-state prediction.</p>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}

function SummaryCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 break-words font-mono text-lg font-semibold tabular-nums text-slate-950">{value}</p>{detail && <p className="mt-1 text-xs leading-5 text-slate-600">{detail}</p>}</article>;
}
