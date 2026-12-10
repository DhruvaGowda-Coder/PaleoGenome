"use client";

import React, { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { WorkspaceShell } from "@/components/app/WorkspaceShell";
import { StyledDropdown } from "@/components/app/StyledDropdown";
import { parseFastaText } from "@/lib/paleogenome/fasta";
import type { DNASequenceRecord } from "@/lib/paleogenome/types";
import { AlertCircle, ArrowRight, LoaderCircle, Play, RotateCcw } from "lucide-react";

const InteractiveDnaHelix = dynamic(
  () => import("@/components/dna3d/InteractiveDnaHelix").then((module) => module.InteractiveDnaHelix),
  { ssr: false, loading: () => <div className="grid h-[340px] place-items-center rounded-2xl border border-slate-200 bg-slate-50 text-sm text-slate-500">Loading the 3D DNA view…</div> },
);

type ReconstructionOutput = {
  originalSequence: string;
  reconstructedSequence: string;
  totalRepairedBases: number;
  overallConfidence: number | null;
  outputNote: string;
};

type ModelHealth = { modelLoaded?: boolean; device?: string; note?: string };
type SavedRun = {
  sequence: string;
  recordLabel?: string;
  recordDescription?: string;
  neural?: ReconstructionOutput;
  maskedTruth?: Array<{ index: number; base: string }>;
  updatedAt: string;
};

const SAVED_RUN_KEY = "paleogenome-current-run";
const WORKSPACE_KEY = "paleogenome-reconstruction-workspace";
const MAMMOTH_BENCHMARK_LENGTH = 500;
const MAMMOTH_BENCHMARK_MASK_START = 41;
const MAMMOTH_BENCHMARK_MASK_END = 60;

type WorkspaceSnapshot = {
  records: DNASequenceRecord[];
  activeId: string;
  manualText: string;
  parseErrors: string[];
  benchmarkLoaded: boolean;
  maskedPositions: number[];
  maskStart: string;
  maskEnd: string;
  reconstructionOutput: ReconstructionOutput | null;
  windowSize: number;
  windowStart: number;
};

function getApiUrl() {
  const configured = process.env.NEXT_PUBLIC_RECONSTRUCTION_API_URL;
  if (configured) return configured.replace(/\/$/, "");
  if (typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname)) {
    return "http://127.0.0.1:8000";
  }
  return "https://paleogenome-api.onrender.com";
}

const WINDOW_SIZES = [48, 96, 180];
const MAMMOTH_ARTWORK = { src: "/media/species/ai_mammoth.jpg", alt: "AI-generated woolly mammoth artwork" };
const BASE_STYLE: Record<string, string> = {
  A: "bg-emerald-100 text-emerald-950 border-emerald-300",
  C: "bg-blue-100 text-blue-950 border-blue-300",
  G: "bg-amber-100 text-amber-950 border-amber-300",
  T: "bg-rose-100 text-rose-950 border-rose-300",
  N: "bg-slate-200 text-slate-800 border-slate-400",
  ambiguous: "bg-violet-100 text-violet-950 border-violet-300",
};

function isCanonical(base: string) {
  return base === "A" || base === "C" || base === "G" || base === "T";
}

function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor: string }) {
  return <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-slate-800">{children}</label>;
}

export default function ReconstructionPage() {
  function clearSavedRun() {
    runVersion.current += 1;
    window.sessionStorage.removeItem(SAVED_RUN_KEY);
    window.dispatchEvent(new Event("paleogenome-run-updated"));
  }

  function saveRun(sequenceForRun: string, record: Pick<SavedRun, "recordLabel" | "recordDescription">, update: Partial<Pick<SavedRun, "neural" | "maskedTruth">>) {
    let previous: SavedRun | null = null;
    try {
      const stored = window.sessionStorage.getItem(SAVED_RUN_KEY);
      if (stored) previous = JSON.parse(stored) as SavedRun;
    } catch {
      previous = null;
    }
    const next: SavedRun = {
      sequence: sequenceForRun,
      ...(previous?.sequence === sequenceForRun ? previous : {}),
      ...record,
      ...update,
      updatedAt: new Date().toISOString(),
    };
    window.sessionStorage.setItem(SAVED_RUN_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("paleogenome-run-updated"));
  }

  const [records, setRecords] = useState<DNASequenceRecord[]>([]);
  const [activeId, setActiveId] = useState("");
  const [manualText, setManualText] = useState("");
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [loadingBenchmark, setLoadingBenchmark] = useState(false);
  const [benchmarkLoaded, setBenchmarkLoaded] = useState(false);
  const [maskedPositions, setMaskedPositions] = useState<Set<number>>(new Set());
  const [maskStart, setMaskStart] = useState("");
  const [maskEnd, setMaskEnd] = useState("");
  const [maskError, setMaskError] = useState("");
  const [modelAvailable, setModelAvailable] = useState(false);
  const [modelDevice, setModelDevice] = useState("");
  const [isReconstructing, setIsReconstructing] = useState(false);
  const [reconstructionError, setReconstructionError] = useState("");
  const [reconstructionOutput, setReconstructionOutput] = useState<ReconstructionOutput | null>(null);
  const [windowSize, setWindowSize] = useState(96);
  const [windowStart, setWindowStart] = useState(0);
  const [helixWindowStart, setHelixWindowStart] = useState(0);
  const [workspaceRestored, setWorkspaceRestored] = useState(false);
  const inputCounter = useRef(0);
  const runVersion = useRef(0);
  const fastaInputRef = useRef<HTMLInputElement>(null);
  const activeRecord = records.find((record) => record.localId === activeId) ?? null;
  const sequence = activeRecord?.sequence ?? "";
  const visibleSequence = useMemo(
    () => sequence.slice(windowStart, Math.min(sequence.length, windowStart + windowSize)),
    [sequence, windowStart, windowSize],
  );
  const stats = useMemo(() => {
    const counts = { A: 0, C: 0, G: 0, T: 0, N: 0, ambiguous: 0 };
    for (const base of sequence) {
      if (base === "A" || base === "C" || base === "G" || base === "T" || base === "N") counts[base] += 1;
      else counts.ambiguous += 1;
    }
    const canonical = counts.A + counts.C + counts.G + counts.T;
    const gcPercent = canonical ? ((counts.G + counts.C) / canonical) * 100 : null;
    return { ...counts, gcPercent };
  }, [sequence]);

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(WORKSPACE_KEY);
      if (stored) {
        const snapshot = JSON.parse(stored) as WorkspaceSnapshot;
        const validRecords = Array.isArray(snapshot.records) && snapshot.records.every((record) =>
          record && typeof record.localId === "string" && typeof record.identifier === "string" && typeof record.sequence === "string",
        );
        const storedActive = Array.isArray(snapshot.records) ? snapshot.records.find((record) => record.localId === snapshot.activeId) ?? snapshot.records[0] : undefined;
        const isLegacyFullGenomeDemo = Boolean(snapshot.benchmarkLoaded) && Boolean(storedActive) && (
          storedActive!.sequence.length !== MAMMOTH_BENCHMARK_LENGTH || storedActive!.identifier !== "Woolly mammoth reference fragment (500 bp)"
        );
        if (isLegacyFullGenomeDemo) {
          // Older browser sessions cached the complete 16,770 bp reference as the default demo.
          // Drop that stale workspace and its paired result so the new 500 bp example can load cleanly.
          window.sessionStorage.removeItem(WORKSPACE_KEY);
          window.sessionStorage.removeItem(SAVED_RUN_KEY);
          window.dispatchEvent(new Event("paleogenome-run-updated"));
        } else if (validRecords) {
          const restoredRecords = snapshot.records;
          const active = restoredRecords.find((record) => record.localId === snapshot.activeId) ?? restoredRecords[0];
          const restoredWindowSize = WINDOW_SIZES.includes(snapshot.windowSize) ? snapshot.windowSize : 96;
          const savedMaskPositions = Array.isArray(snapshot.maskedPositions) ? snapshot.maskedPositions.filter((position) => Number.isInteger(position) && position >= 0 && position < (active?.sequence.length ?? 0)) : [];
          const restoreBenchmarkMask = Boolean(snapshot.benchmarkLoaded) && savedMaskPositions.length === 0 && (active?.sequence.length ?? 0) >= MAMMOTH_BENCHMARK_MASK_END;
          setRecords(restoredRecords);
          setActiveId(active?.localId ?? "");
          setManualText(typeof snapshot.manualText === "string" ? snapshot.manualText : "");
          setParseErrors(Array.isArray(snapshot.parseErrors) ? snapshot.parseErrors : []);
          setBenchmarkLoaded(Boolean(snapshot.benchmarkLoaded));
          setMaskedPositions(new Set(restoreBenchmarkMask ? Array.from({ length: MAMMOTH_BENCHMARK_MASK_END - MAMMOTH_BENCHMARK_MASK_START + 1 }, (_, offset) => MAMMOTH_BENCHMARK_MASK_START - 1 + offset) : savedMaskPositions));
          setMaskStart(restoreBenchmarkMask ? String(MAMMOTH_BENCHMARK_MASK_START) : typeof snapshot.maskStart === "string" ? snapshot.maskStart : "");
          setMaskEnd(restoreBenchmarkMask ? String(MAMMOTH_BENCHMARK_MASK_END) : typeof snapshot.maskEnd === "string" ? snapshot.maskEnd : "");
          setReconstructionOutput(snapshot.reconstructionOutput ?? null);
          setWindowSize(restoredWindowSize);
          setWindowStart(restoreBenchmarkMask ? Math.floor((MAMMOTH_BENCHMARK_MASK_START - 1) / restoredWindowSize) * restoredWindowSize : Math.min(Math.max(0, Number(snapshot.windowStart) || 0), Math.max(0, (active?.sequence.length ?? 0) - 1)));
          const firstMaskedPosition = (restoreBenchmarkMask ? MAMMOTH_BENCHMARK_MASK_START - 1 : savedMaskPositions[0]) ?? 0;
          setHelixWindowStart(Math.floor(firstMaskedPosition / 32) * 32);
          inputCounter.current = restoredRecords.reduce((max, record) => {
            const match = record.localId.match(/^browser-input-(\d+)-/);
            return Math.max(max, match ? Number(match[1]) : 0);
          }, 0);
        }
      }
    } catch {
      window.sessionStorage.removeItem(WORKSPACE_KEY);
    } finally {
      setWorkspaceRestored(true);
    }
  }, []);

  useEffect(() => {
    if (!workspaceRestored) return;
    const hasData = records.length > 0 || Boolean(manualText.trim()) || parseErrors.length > 0 || Boolean(reconstructionOutput);
    if (!hasData) {
      window.sessionStorage.removeItem(WORKSPACE_KEY);
      return;
    }
    const snapshot: WorkspaceSnapshot = {
      records,
      activeId,
      manualText,
      parseErrors,
      benchmarkLoaded,
      maskedPositions: Array.from(maskedPositions),
      maskStart,
      maskEnd,
      reconstructionOutput,
      windowSize,
      windowStart,
    };
    try {
      window.sessionStorage.setItem(WORKSPACE_KEY, JSON.stringify(snapshot));
    } catch {
      // A very large upload may exceed the browser tab's session storage quota.
    }
  }, [workspaceRestored, records, activeId, manualText, parseErrors, benchmarkLoaded, maskedPositions, maskStart, maskEnd, reconstructionOutput, windowSize, windowStart]);

  useEffect(() => {
    const apiUrl = getApiUrl();
    if (!apiUrl) return;
    const controller = new AbortController();
    fetch(`${apiUrl}/`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Inference service is unavailable");
        return (await response.json()) as ModelHealth;
      })
      .then((health) => {
        setModelAvailable(Boolean(health.modelLoaded));
        setModelDevice(health.device ?? "");
      })
      .catch(() => setModelAvailable(false));
    return () => controller.abort();
  }, []);

  function activateRecord(record: DNASequenceRecord) {
    clearSavedRun();
    setActiveId(record.localId);
    setMaskedPositions(new Set());
    setWindowStart(0);
    setHelixWindowStart(0);
    setMaskStart("");
    setMaskEnd("");
    setMaskError("");
    setReconstructionOutput(null);
    setReconstructionError("");
  }

  function receiveRecords(nextRecords: DNASequenceRecord[], errors: string[]) {
    setParseErrors(errors);
    if (!nextRecords.length) return;
    setBenchmarkLoaded(false);
    clearSavedRun();
    const identified = nextRecords.map((record, index) => ({ ...record, localId: `browser-input-${++inputCounter.current}-${index}` }));
    setRecords((current) => current.length && nextRecords[0].source === "manual" ? [...current, ...identified] : identified);
    setActiveId(identified[0].localId);
    setMaskedPositions(new Set());
    setWindowStart(0);
    setHelixWindowStart(0);
    setMaskStart("");
    setMaskEnd("");
    setReconstructionOutput(null);
    setReconstructionError("");
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = parseFastaText(await file.text(), "upload", file.name, false);
      receiveRecords(parsed.records, parsed.errors);
    } catch {
      setParseErrors(["The selected file could not be read. Try another FASTA file."]);
    }
    event.target.value = "";
  }

  async function loadMammothReferenceBenchmark() {
    setLoadingBenchmark(true);
    try {
      const response = await fetch("/examples/woolly-mammoth-NC_007596.2-first-500bp.fasta");
      if (!response.ok) throw new Error("The mammoth reference benchmark could not be loaded.");
      const parsed = parseFastaText(await response.text(), "upload", "Woolly mammoth reference NC_007596.2", false);
      const reference = parsed.records[0];
      const start = MAMMOTH_BENCHMARK_MASK_START;
      const end = MAMMOTH_BENCHMARK_MASK_END;
      const sample = reference?.sequence;
      if (!reference || !sample || sample.length < end || Array.from(sample.slice(start - 1, end)).some((base) => !isCanonical(base))) {
        throw new Error("The mammoth reference does not contain the expected clean benchmark interval.");
      }
      receiveRecords([{
        ...reference,
        sequence: sample,
        identifier: "Woolly mammoth reference fragment (500 bp)",
        description: `First ${MAMMOTH_BENCHMARK_LENGTH} bp of GenBank NC_007596.2; reference sequence, not an ancient read · 20 bases artificially masked at positions ${start}–${end}`,
      }], parsed.errors);
      setMaskedPositions(new Set(Array.from({ length: end - start + 1 }, (_, offset) => start - 1 + offset)));
      setMaskStart(String(start));
      setMaskEnd(String(end));
      setWindowStart(Math.floor((start - 1) / windowSize) * windowSize);
      setHelixWindowStart(Math.floor((start - 1) / 32) * 32);
      setBenchmarkLoaded(true);
    } catch (error) {
      setBenchmarkLoaded(false);
      setParseErrors([error instanceof Error ? error.message : "The mammoth reference benchmark could not be loaded."]);
    } finally {
      setLoadingBenchmark(false);
    }
  }

  function loadManualSequence() {
    const parsed = parseFastaText(manualText, "manual", undefined, true);
    receiveRecords(parsed.records, parsed.errors);
    if (parsed.records.length) setManualText("");
  }

  function applyMask() {
    if (!sequence) return;
    const start = Number(maskStart);
    const end = Number(maskEnd);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > sequence.length) {
      setMaskError(`Choose coordinates from 1 to ${sequence.length}, with the start before the end.`);
      return;
    }
    const next = new Set(maskedPositions);
    for (let index = start - 1; index < end; index += 1) {
      if (!isCanonical(sequence[index])) {
        setMaskError(`Region ${start}–${end} contains an ambiguous or naturally unknown base at position ${index + 1}. Select only A, C, G, or T bases.`);
        return;
      }
      next.add(index);
    }
    setMaskedPositions(next);
    clearSavedRun();
    setMaskError("");
    setReconstructionOutput(null);
    setWindowStart(Math.floor((start - 1) / windowSize) * windowSize);
    setHelixWindowStart(Math.floor((start - 1) / 32) * 32);
  }

  function clearWorkspace() {
    clearSavedRun();
    window.sessionStorage.removeItem(WORKSPACE_KEY);
    if (fastaInputRef.current) fastaInputRef.current.value = "";
    setRecords([]);
    setActiveId("");
    setMaskedPositions(new Set());
    setParseErrors([]);
    setBenchmarkLoaded(false);
    setMaskError("");
    setManualText("");
    setWindowStart(0);
    setHelixWindowStart(0);
    setReconstructionOutput(null);
    setReconstructionError("");
  }

  function getMaskedRegions() {
    const positions = new Set(maskedPositions);
    for (let index = 0; index < sequence.length; index += 1) {
      if (!isCanonical(sequence[index])) positions.add(index);
    }
    const sorted = Array.from(positions).sort((a, b) => a - b);
    const regions: Array<{ start: number; end: number }> = [];
    for (const position of sorted) {
      const previous = regions[regions.length - 1];
      if (previous && previous.end === position) previous.end = position + 1;
      else regions.push({ start: position + 1, end: position + 1 });
    }
    return regions;
  }

  function getDisplayedInputSequence() {
    const submitted = sequence.split("");
    for (const region of getMaskedRegions()) {
      for (let index = region.start - 1; index < region.end; index += 1) submitted[index] = "N";
    }
    return submitted.join("");
  }

  function getMaskedTruth() {
    return Array.from(maskedPositions).sort((a, b) => a - b).map((index) => ({ index, base: sequence[index] }));
  }

  async function runReconstruction() {
    if (!sequence || !modelAvailable || isReconstructing) return;
    const apiUrl = getApiUrl();
    if (!apiUrl) return;
    setIsReconstructing(true);
    setReconstructionError("");
    setReconstructionOutput(null);
    clearSavedRun();
    const requestVersion = runVersion.current;
    const regions = getMaskedRegions();
    const submitted = getDisplayedInputSequence().split("");
    try {
      const response = await fetch(`${apiUrl}/api/reconstruct`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sequence, maskedRegions: regions }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || `Inference failed (${response.status}).`);
      if (requestVersion !== runVersion.current) return;
      const output = data as ReconstructionOutput;
      setReconstructionOutput(output);
      saveRun(submitted.join(""), { recordLabel: activeRecord?.identifier, recordDescription: activeRecord?.description }, { neural: output, maskedTruth: getMaskedTruth() });
    } catch (error) {
      if (requestVersion === runVersion.current) setReconstructionError(error instanceof Error ? error.message : "The reconstruction request failed.");
    } finally {
      setIsReconstructing(false);
    }
  }

  const rangeEnd = Math.min(sequence.length, windowStart + windowSize);
  const canPrevious = windowStart > 0;
  const canNext = rangeEnd < sequence.length;

  return (
    <WorkspaceShell active="/reconstruct">
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="max-w-3xl">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-teal-800">DNA reconstruction</p>
            <h1 className="font-serif text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Sequence workspace</h1>
            <p className="mt-3 text-base leading-7 text-slate-700">Load a real FASTA sequence to inspect its bases and create a reversible masking experiment. Uploads are read in this browser; running a method sends the sequence to the configured inference service, which does not save it.</p>
          </div>
          <button type="button" onClick={clearWorkspace} className="group inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-teal-700 hover:bg-teal-50 hover:text-teal-900 hover:shadow-md active:translate-y-0 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"><RotateCcw className="h-4 w-4 transition-transform duration-300 group-hover:rotate-[-35deg] group-active:rotate-[-180deg]" /> Clear data</button>
        </div>

        {activeRecord && <section aria-labelledby="dna-3d-heading" className="mb-6">
          <div className="mb-3">
            <h2 id="dna-3d-heading" className="text-lg font-semibold text-slate-950">DNA 3D model</h2>
            <p className="mt-1 text-sm text-slate-600">{reconstructionOutput ? "Compare the masked input with the model-filled output. This is an experimental demo, not verified repair of real DNA damage." : "A rotating view of the loaded sequence. Run the model to compare its output beside the masked input."}</p>
          </div>
          {reconstructionOutput ? <div className="grid gap-5 lg:grid-cols-2">
            <InteractiveDnaHelix sequence={sequence} maskedPositions={maskedPositions} reconstructedSequence={reconstructionOutput.reconstructedSequence} isReconstructed={false} isReconstructing={isReconstructing} forceMode="damaged" title="Masked input" badgeLabel="Hidden bases shown as gaps" hideModeSwitcher canvasHeight="h-[340px] sm:h-[380px]" windowStart={helixWindowStart} windowSize={32} />
            <InteractiveDnaHelix sequence={sequence} maskedPositions={maskedPositions} reconstructedSequence={reconstructionOutput.reconstructedSequence} isReconstructed isReconstructing={isReconstructing} forceMode="reconstructed" title="Model-filled output" badgeLabel="Experimental output · unvalidated" hideModeSwitcher canvasHeight="h-[340px] sm:h-[380px]" windowStart={helixWindowStart} windowSize={32} />
          </div> : <InteractiveDnaHelix sequence={sequence} maskedPositions={maskedPositions} isReconstructed={false} isReconstructing={isReconstructing} windowStart={helixWindowStart} windowSize={32} />}
        </section>}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.72fr)]">
          <section aria-labelledby="source-heading" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5">
              <h2 id="source-heading" className="text-lg font-semibold text-slate-950">Sequence input</h2>
              <p className="mt-1 text-sm text-slate-600">Choose a FASTA file or paste a sequence. Input is parsed in this browser; it is sent to the configured inference service only when you run a method.</p>
            </div>
            <div>
              <FieldLabel htmlFor="fasta-file">Upload FASTA file</FieldLabel>
              <input ref={fastaInputRef} id="fasta-file" type="file" accept=".fa,.fasta,.fna,.fas,.txt,text/plain" onChange={handleFile} className="block w-full cursor-pointer rounded-lg border border-slate-300 bg-white text-sm text-slate-700 file:mr-4 file:border-0 file:bg-teal-800 file:px-4 file:py-2.5 file:font-semibold file:text-white hover:file:bg-teal-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700" />
              <p className="mt-2 text-xs text-slate-600">FASTA records may contain A, C, G, T, IUPAC ambiguity symbols, and N.</p>
            </div>

            <button type="button" onClick={loadMammothReferenceBenchmark} disabled={!workspaceRestored || loadingBenchmark} className="mt-5 rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 disabled:cursor-wait disabled:opacity-60">{!workspaceRestored ? "Preparing workspace…" : loadingBenchmark ? "Loading 500 bp demo…" : "Load 500 bp mammoth demo"}</button>
            {benchmarkLoaded && <p role="status" className="mt-2 text-sm leading-5 text-emerald-800">Loaded a {sequence.length.toLocaleString()} bp excerpt from the 16,770 bp NC_007596.2 woolly mammoth reference. This is not a raw ancient read. Twenty known bases are deliberately hidden at positions 41–60 for scoring.</p>}

            <div className="mt-6 border-t border-slate-200 pt-5">
              <FieldLabel htmlFor="manual-sequence">Or paste a DNA sequence</FieldLabel>
              <textarea id="manual-sequence" value={manualText} onChange={(event) => { setManualText(event.target.value); clearSavedRun(); }} rows={4} spellCheck={false} placeholder={">optional_identifier description\nACGTNRY..."} className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20" />
              <button type="button" onClick={loadManualSequence} className="mt-3 rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700">Load sequence locally</button>
            </div>

            {parseErrors.length > 0 && (
              <div role="alert" className="mt-5 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950">
                <p className="font-semibold">Some sequence input needs attention</p>
                <ul className="mt-1 list-inside list-disc space-y-1">{parseErrors.map((error, index) => <li key={`${index}-${error}`}>{error}</li>)}</ul>
              </div>
            )}
          </section>

          <aside className="rounded-2xl border border-teal-900/15 bg-[#edf6f4] p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-900">Model status</p>
                <h2 className="mt-1 text-xl font-semibold text-slate-950">{modelAvailable ? "Experimental model online" : "Inference service offline"}</h2>
              </div>
              <span aria-hidden="true" className={`mt-1 h-3 w-3 rounded-full ${modelAvailable ? "bg-amber-500" : "bg-slate-400"}`} />
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-700">Experimental CNN + BiGRU base-filling model trained with simulated masks. It has not been validated on ancient reads and does not identify species. {modelAvailable ? `Connected on ${modelDevice || "the local service"}.` : "Start the local Python service to run it."}</p>
            <button type="button" onClick={runReconstruction} disabled={!modelAvailable || !sequence || isReconstructing} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-800 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">
              {isReconstructing ? <><LoaderCircle className="h-4 w-4 animate-spin" /> Running baseline…</> : <><Play className="h-4 w-4" /> Run experimental baseline</>}
            </button>
            {!modelAvailable && <p className="mt-2 text-xs text-slate-600">For local testing, start the backend using the instructions in README. A public deployment needs a separately hosted inference service and its URL configured.</p>}
            {reconstructionError && <p role="alert" className="mt-3 flex gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900"><AlertCircle className="h-4 w-4 shrink-0" />{reconstructionError}</p>}
            {reconstructionOutput && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">Filled {reconstructionOutput.totalRepairedBases.toLocaleString()} unknown positions. Open Model Results to check how many deliberately hidden bases matched their original letters.</div>}
          </aside>
        </div>

        <section aria-labelledby="sequence-heading" className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-800">Local sequence viewer</p>
              <h2 id="sequence-heading" className="mt-1 text-xl font-semibold text-slate-950">DNA sequence</h2>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-48">
                <FieldLabel htmlFor="record-select">Loaded sequence</FieldLabel>
                <StyledDropdown id="record-select" value={activeId} disabled={records.length === 0} onChange={(id) => {
                  const selected = records.find((record) => record.localId === id);
                  if (selected) activateRecord(selected);
                }} options={records.length === 0 ? [{ value: "", label: "No sequence loaded" }] : records.map((record) => ({ value: record.localId, label: `${record.identifier} · ${record.sequence.length.toLocaleString()} bp` }))} />
              </div>
            </div>
          </div>

          {!activeRecord ? (
            <div className="py-14 text-center">
              <p className="font-medium text-slate-800">No DNA sequence loaded</p>
              <p className="mt-1 text-sm text-slate-600">Upload a FASTA file or paste a sequence above. No sample data is preloaded.</p>
            </div>
          ) : (
            <>
              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Sequence length" value={`${sequence.length.toLocaleString()} bp`} />
                <Stat label="GC content" value={stats.gcPercent === null ? "Not calculable" : `${stats.gcPercent.toFixed(1)}%`} detail="among unambiguous A/C/G/T bases" />
                <Stat label="Unknown N bases" value={stats.N.toLocaleString()} />
                <Stat label="Ambiguous bases" value={stats.ambiguous.toLocaleString()} />
              </div>

              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm font-semibold text-slate-900" title={activeRecord.identifier}>{activeRecord.identifier}</p>
                    <p className="mt-1 text-xs text-slate-600">{activeRecord.source === "upload" ? `Uploaded file: ${activeRecord.sourceName ?? "unknown"}` : "Manual browser input"}{activeRecord.description ? ` · ${activeRecord.description}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-slate-700">
                    <span id="window-size-label">Window size</span>
                    <StyledDropdown id="window-size" ariaLabelledBy="window-size-label" widthClass="w-36" value={String(windowSize)} onChange={(value) => { setWindowSize(Number(value)); setWindowStart(0); setHelixWindowStart(0); }} options={WINDOW_SIZES.map((size) => ({ value: String(size), label: `${size} bases` }))} />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-medium tabular-nums text-slate-700">Positions {sequence.length ? `${windowStart + 1}–${rangeEnd}` : "0"} of {sequence.length.toLocaleString()}</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => { const nextStart = Math.max(0, windowStart - windowSize); setWindowStart(nextStart); setHelixWindowStart(nextStart); }} disabled={!canPrevious} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-45">Previous</button>
                    <button type="button" onClick={() => { const nextStart = Math.min(Math.max(0, sequence.length - 1), windowStart + windowSize); setWindowStart(nextStart); setHelixWindowStart(nextStart); }} disabled={!canNext} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-45">Next</button>
                  </div>
                </div>

                <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3" aria-label="DNA sequence window">
                  <div className="flex flex-wrap gap-1.5" role="list" aria-label={`Bases at positions ${windowStart + 1} to ${rangeEnd}`}>
                    {Array.from(visibleSequence).map((base, index) => {
                      const position = windowStart + index;
                      const masked = maskedPositions.has(position);
                      const displayBase = masked ? "N" : base;
                      const style = masked ? "bg-orange-100 text-orange-950 border-orange-500 ring-1 ring-orange-400" : BASE_STYLE[base] ?? BASE_STYLE.ambiguous;
                      const coordinate = position % 10 === 0 || position === windowStart;
                      return (
                        <div role="listitem" key={position} className="flex w-8 shrink-0 flex-col items-center gap-1">
                          <span className="h-3 text-[9px] tabular-nums text-slate-500">{coordinate ? (position + 1).toLocaleString() : ""}</span>
                          <span title={`Position ${(position + 1).toLocaleString()}: ${masked ? "experimentally masked base" : base}`} aria-label={`Position ${(position + 1).toLocaleString()}, ${masked ? "experimentally masked" : base}`} className={`grid h-9 w-8 place-items-center rounded border font-mono text-sm font-bold ${style}`}>{displayBase}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-700" aria-label="Nucleotide color legend">
                  {[["A", "Adenine"], ["C", "Cytosine"], ["G", "Guanine"], ["T", "Thymine"], ["N", "Unknown/natural N"], ["◇", "Other IUPAC ambiguity"], ["N", "Artificially masked"]].map(([symbol, label], index) => <span key={`${label}-${index}`} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={`grid h-5 min-w-5 place-items-center rounded border px-1 font-mono font-bold ${index === 6 ? "border-orange-500 bg-orange-100 text-orange-950" : BASE_STYLE[symbol] ?? BASE_STYLE.ambiguous}`}>{symbol}</span>{label}</span>)}
                </div>
              </div>

              {reconstructionOutput && <section aria-labelledby="predicted-sequence-heading" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-emerald-800">Experimental model output</p>
                    <h3 id="predicted-sequence-heading" className="mt-1 font-semibold text-slate-950">Predicted sequence</h3>
                  </div>
                  <p className="text-xs text-slate-600">{reconstructionOutput.totalRepairedBases.toLocaleString()} unknown positions filled · {reconstructionOutput.reconstructedSequence.length.toLocaleString()} bp</p>
                </div>
                <p className="mt-3 text-sm font-medium tabular-nums text-slate-700">Positions {sequence.length ? `${windowStart + 1}–${rangeEnd}` : "0"} of {reconstructionOutput.reconstructedSequence.length.toLocaleString()}</p>
                <div className="mt-3 rounded-lg border border-emerald-200 bg-white p-3" aria-label="Predicted DNA sequence window">
                  <div className="flex flex-wrap gap-1.5" role="list" aria-label={`Predicted bases at positions ${windowStart + 1} to ${rangeEnd}`}>
                    {Array.from(reconstructionOutput.reconstructedSequence.slice(windowStart, rangeEnd)).map((base, index) => {
                      const position = windowStart + index;
                      const replacedUnknown = (maskedPositions.has(position) || !isCanonical(sequence[position] ?? "N")) && isCanonical(base);
                      const style = BASE_STYLE[base] ?? BASE_STYLE.ambiguous;
                      return (
                        <div role="listitem" key={position} className="flex w-8 shrink-0 flex-col items-center gap-1">
                          <span className="h-3 text-[9px] tabular-nums text-slate-500">{position % 10 === 0 || position === windowStart ? (position + 1).toLocaleString() : ""}</span>
                          <span title={`Position ${(position + 1).toLocaleString()}: ${base}${replacedUnknown ? ", model-filled at an unknown or masked input position" : ""}`} aria-label={`Position ${(position + 1).toLocaleString()}, predicted ${base}${replacedUnknown ? ", filled unknown position" : ""}`} className={`grid h-9 w-8 place-items-center rounded border font-mono text-sm font-bold ${style} ${replacedUnknown ? "ring-2 ring-emerald-500 ring-offset-1" : ""}`}>{base}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs leading-5 text-slate-600">
                  <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-4 w-4 rounded border border-emerald-500 bg-white ring-2 ring-emerald-500 ring-offset-1" /> Green outline = model-filled at an unknown or masked input position</span>
                  <span>This experimental output is not validated as ancient-DNA repair. Compare deliberately hidden bases on the Model Results page.</span>
                </div>
              </section>}

              <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.7fr)]">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="font-semibold text-slate-950">Experimental masking</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600">Select a 1-based region of known A/C/G/T bases. The page keeps the original letters to score your hidden positions; orange N marks the input sent for reconstruction, not a prediction.</p>
                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    <div><FieldLabel htmlFor="mask-start">Start position</FieldLabel><input id="mask-start" type="number" min="1" max={sequence.length} value={maskStart} onChange={(event) => setMaskStart(event.target.value)} style={{ colorScheme: "light" }} className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20" /></div>
                    <div><FieldLabel htmlFor="mask-end">End position</FieldLabel><input id="mask-end" type="number" min="1" max={sequence.length} value={maskEnd} onChange={(event) => setMaskEnd(event.target.value)} style={{ colorScheme: "light" }} className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20" /></div>
                    <button type="button" onClick={applyMask} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">Mask region</button>
                    <button type="button" onClick={() => { setMaskedPositions(new Set()); setMaskError(""); setReconstructionOutput(null); clearSavedRun(); }} disabled={maskedPositions.size === 0} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45">Restore all</button>
                  </div>
                  {maskError && <p role="alert" className="mt-3 text-sm text-rose-800">{maskError}</p>}
                  <p className="mt-3 text-xs text-slate-600">{maskedPositions.size.toLocaleString()} artificially masked position{maskedPositions.size === 1 ? "" : "s"} · N in gray is naturally present in the input.</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <h3 className="font-semibold text-slate-950">Reconstruction results</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{reconstructionOutput ? "The model has returned an experimental sequence. Review the separate sequence panel above and compare hidden bases on Model Results." : "No model output is available yet. Masking only hides selected bases; it does not predict replacements."}</p>
                  {reconstructionOutput ? (
                    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
                      <p className="font-semibold">Experimental CNN + BiGRU output</p>
                      <p className="mt-1">Filled {reconstructionOutput.totalRepairedBases.toLocaleString()} unknown positions. Check Model Results to compare the guesses with the original letters at deliberately hidden positions. This demo does not measure repair accuracy on naturally damaged ancient reads.</p>
                      <Link href="/results" className="mt-3 inline-flex items-center gap-1 font-semibold text-teal-900 underline underline-offset-2">View this run’s comparison <ArrowRight className="h-3.5 w-3.5" /></Link>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-5 text-sm leading-6 text-slate-600">Mask a known region or load a sequence containing N, then use the experimental baseline above. It predicts unknowns from local sequence context.</div>
                  )}
                </div>
              </div>
              {benchmarkLoaded && reconstructionOutput && <section aria-labelledby="sample-artwork-heading" className="mt-5 grid gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(180px,280px)_minmax(0,1fr)] sm:items-center">
                <Image src={MAMMOTH_ARTWORK.src} alt={MAMMOTH_ARTWORK.alt} width={1280} height={853} className="h-44 w-full rounded-lg bg-slate-100 object-cover object-center" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-teal-800">Benchmark animal artwork</p>
                  <h3 id="sample-artwork-heading" className="mt-1 text-lg font-semibold text-slate-950">Woolly mammoth</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">AI-generated visual artwork for the loaded mammoth reference. It is not produced by the DNA model.</p>
                </div>
              </section>}
            </>
          )}
        </section>
      </div>
    </WorkspaceShell>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <div className="rounded-lg border border-slate-200 bg-white px-4 py-3"><p className="text-xs font-medium text-slate-600">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums text-slate-950">{value}</p>{detail && <p className="text-[11px] text-slate-600">{detail}</p>}</div>;
}

