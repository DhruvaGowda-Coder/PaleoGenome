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

    const maskedIndexes = new Set(Array.isArray(workspace.maskedPositions)
      ? workspace.maskedPositions.filter((index) => Number.isInteger(index) && index >= 0 && index < activeRecord.sequence.length)
      : []);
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

  return (
    <WorkspaceShell active="/results">
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-800">Run-specific comparison</p>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Model results</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-700">This page compares nucleotide proportions in your input and the model output from the current run.</p>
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
                  <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">The bars show the proportion of A, C, G, T, and unknown or ambiguous bases in the input and available output.</p>
                  {run.recordDescription && <p className="mt-2 max-w-3xl text-xs leading-5 text-slate-600">{run.recordDescription}</p>}
                </div>
              </div>

              <div className="mt-6 space-y-6">
                <CompositionBar label="Input sequence" sequence={input} />
                {neuralSequence && <CompositionBar label="CNN + BiGRU output" sequence={neuralSequence} />}
              </div>

              <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
                {BASES.map(({ key, label, color }) => <span key={key} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${color}`} />{key} · {label}</span>)}
              </div>
            </section>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}

