"use client";

import React, { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { WorkspaceShell } from "@/components/app/WorkspaceShell";
import { StyledDropdown } from "@/components/app/StyledDropdown";
import { parseFastaText } from "@/lib/paleogenome/fasta";
import type { DNASequenceRecord } from "@/lib/paleogenome/types";
import { AlertCircle, ArrowRight, LoaderCircle, Play } from "lucide-react";
import benchmark from "../../../public/data/imputation-benchmark.json";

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

const SAVED_RUN_KEY = "paleogenome-current-run";

function getApiUrl() {
  const configured = process.env.NEXT_PUBLIC_RECONSTRUCTION_API_URL;
  if (configured) return configured.replace(/\/$/, "");
  if (typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname)) {
    return "http://127.0.0.1:8000";
  }
  return "https://paleogenome-api.onrender.com";
}

const WINDOW_SIZES = [48, 96, 180];
const neuralBenchmarkAccuracy = `${(benchmark.overall.neural.accuracy * 100).toFixed(2)}%`;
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
  useEffect(() => {
    window.sessionStorage.removeItem("paleogenome-demo-run");
  }, []);

  function clearSavedRun() {
    runVersion.current += 1;
    window.sessionStorage.removeItem(SAVED_RUN_KEY);
    window.dispatchEvent(new Event("paleogenome-run-updated"));
  }

  function saveRun(sequenceForRun: string, update: Partial<Pick<SavedRun, "neural" | "reference" | "maskedTruth">>) {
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
  const [loadingExample, setLoadingExample] = useState(false);
  const [exampleLoaded, setExampleLoaded] = useState(false);
  const [maskedPositions, setMaskedPositions] = useState<Set<number>>(new Set());
  const [maskStart, setMaskStart] = useState("");
  const [maskEnd, setMaskEnd] = useState("");
  const [maskError, setMaskError] = useState("");
  const [modelAvailable, setModelAvailable] = useState(false);
  const [modelDevice, setModelDevice] = useState("");
  const [isReconstructing, setIsReconstructing] = useState(false);
  const [reconstructionError, setReconstructionError] = useState("");
  const [reconstructionOutput, setReconstructionOutput] = useState<ReconstructionOutput | null>(null);
  const [referenceOptions, setReferenceOptions] = useState<Array<{ value: string; label: string }>>([]);
  const [selectedReferenceSpecies, setSelectedReferenceSpecies] = useState("mammoth");
  const [referenceCandidate, setReferenceCandidate] = useState<ReferenceCandidate | null>(null);
  const [referenceError, setReferenceError] = useState("");
  const [windowSize, setWindowSize] = useState(96);
  const [windowStart, setWindowStart] = useState(0);
  const inputCounter = useRef(0);
  const runVersion = useRef(0);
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
    fetch(`${apiUrl}/api/species`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Reference catalog is unavailable");
        return (await response.json()) as Record<string, { commonName?: string; scientificName?: string; livingRelative?: string }>;
      })
      .then((species) => {
        const options = Object.entries(species).map(([id, item]) => ({ value: id, label: `${item.commonName ?? id} · ${item.livingRelative ?? "living relative"}` }));
        setReferenceOptions(options);
        if (options.length && !options.some((option) => option.value === selectedReferenceSpecies)) setSelectedReferenceSpecies(options[0].value);
      })
      .catch(() => setReferenceOptions([]));
    return () => controller.abort();
  }, []);

  function activateRecord(record: DNASequenceRecord) {
    clearSavedRun();
    setActiveId(record.localId);
    setMaskedPositions(new Set());
    setWindowStart(0);
    setMaskStart("");
    setMaskEnd("");
    setMaskError("");
    setReconstructionOutput(null);
    setReconstructionError("");
    setReferenceCandidate(null);
    setReferenceError("");
  }

  function receiveRecords(nextRecords: DNASequenceRecord[], errors: string[]) {
    setParseErrors(errors);
    if (!nextRecords.length) return;
    setExampleLoaded(false);
    clearSavedRun();
    const identified = nextRecords.map((record, index) => ({ ...record, localId: `browser-input-${++inputCounter.current}-${index}` }));
    setRecords((current) => current.length && nextRecords[0].source === "manual" ? [...current, ...identified] : identified);
    setActiveId(identified[0].localId);
    setMaskedPositions(new Set());
    setWindowStart(0);
    setMaskStart("");
    setMaskEnd("");
    setReconstructionOutput(null);
    setReconstructionError("");
    setReferenceCandidate(null);
    setReferenceError("");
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

  async function loadAncientReadExample() {
    setLoadingExample(true);
    try {
      const response = await fetch("/examples/krestovka-ancient-read-sample.fasta");
      if (!response.ok) throw new Error("The example FASTA could not be loaded.");
      const text = await response.text();
      const parsed = parseFastaText(text, "upload", "Krestovka mammoth ancient reads (ENA ERR5032110)", false);
      const firstRead = parsed.records[0];
      if (!firstRead) throw new Error("The mammoth FASTA did not contain a readable sequence.");
      const demoStart = 20;
      const demoEnd = Math.min(35, firstRead.sequence.length);
      const demoPositions = Array.from({ length: Math.max(0, demoEnd - demoStart + 1) }, (_, offset) => demoStart - 1 + offset);
      if (!demoPositions.length || demoPositions.some((index) => !isCanonical(firstRead.sequence[index]))) {
        throw new Error("The example read does not have a clean region for the masking demo.");
      }
      receiveRecords([{
        ...firstRead,
        identifier: "Krestovka mammoth read",
        description: `ENA ERR5032110.1 · demo mask ${demoStart}–${demoEnd}`,
      }], parsed.errors);
      setMaskedPositions(new Set(demoPositions));
      setMaskStart(String(demoStart));
      setMaskEnd(String(demoEnd));
      setMaskError("");
      setExampleLoaded(true);
    } catch (error) {
      setExampleLoaded(false);
      setParseErrors([error instanceof Error ? error.message : "The example FASTA could not be loaded."]);
    } finally {
      setLoadingExample(false);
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
    setReferenceCandidate(null);
    setWindowStart(Math.floor((start - 1) / windowSize) * windowSize);
  }

  function clearWorkspace() {
    clearSavedRun();
    setRecords([]);
    setActiveId("");
    setMaskedPositions(new Set());
    setParseErrors([]);
    setExampleLoaded(false);
    setMaskError("");
    setManualText("");
    setWindowStart(0);
    setReconstructionOutput(null);
    setReconstructionError("");
    setReferenceCandidate(null);
    setReferenceError("");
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
      saveRun(submitted.join(""), { neural: output, maskedTruth: getMaskedTruth() });
    } catch (error) {
      if (requestVersion === runVersion.current) setReconstructionError(error instanceof Error ? error.message : "The reconstruction request failed.");
    } finally {
      setIsReconstructing(false);
    }
  }

  async function runReferenceCandidate() {
    if (!sequence || !selectedReferenceSpecies || !referenceOptions.length || isReconstructing) return;
    const apiUrl = getApiUrl();
    if (!apiUrl) return;
    setIsReconstructing(true);
    setReferenceError("");
    setReferenceCandidate(null);
    const regions = getMaskedRegions();
    const submitted = getDisplayedInputSequence().split("");
    if (reconstructionOutput) saveRun(submitted.join(""), { neural: reconstructionOutput, reference: undefined, maskedTruth: getMaskedTruth() });
    else clearSavedRun();
    const requestVersion = runVersion.current;
    try {
      const response = await fetch(`${apiUrl}/api/reference-first-hybrid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sequence, speciesId: selectedReferenceSpecies, maskedRegions: regions }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || `Reference comparison failed (${response.status}).`);
      if (requestVersion !== runVersion.current) return;
      const candidate = data as ReferenceCandidate;
      setReferenceCandidate(candidate);
      saveRun(submitted.join(""), { reference: candidate, maskedTruth: getMaskedTruth() });
    } catch (error) {
      if (requestVersion === runVersion.current) setReferenceError(error instanceof Error ? error.message : "The relative-reference comparison failed.");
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
        <div className="mb-8 max-w-3xl">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-teal-800">DNA reconstruction</p>
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Sequence workspace</h1>
          <p className="mt-3 text-base leading-7 text-slate-700">Load a real FASTA sequence to inspect its bases and create a reversible masking experiment. Uploads are read in this browser; running a method sends the sequence to the configured inference service, which does not save it.</p>
        </div>

        {activeRecord && <section aria-labelledby="dna-3d-heading" className="mb-6">
          <div className="mb-3">
            <h2 id="dna-3d-heading" className="text-lg font-semibold text-slate-950">DNA 3D model</h2>
            <p className="mt-1 text-sm text-slate-600">{reconstructionOutput ? "Compare the masked input with the model-filled output. This is an experimental demo, not verified repair of real DNA damage." : "A rotating view of the loaded sequence. Run the model to compare its output beside the masked input."}</p>
          </div>
          {reconstructionOutput ? <div className="grid gap-5 lg:grid-cols-2">
            <InteractiveDnaHelix sequence={sequence} maskedPositions={maskedPositions} reconstructedSequence={reconstructionOutput.reconstructedSequence} isReconstructed={false} isReconstructing={isReconstructing} forceMode="damaged" title="Masked input" badgeLabel="Hidden bases shown as gaps" hideModeSwitcher canvasHeight="h-[340px] sm:h-[380px]" windowStart={windowStart} windowSize={windowSize} />
            <InteractiveDnaHelix sequence={sequence} maskedPositions={maskedPositions} reconstructedSequence={reconstructionOutput.reconstructedSequence} isReconstructed isReconstructing={isReconstructing} forceMode="reconstructed" title="Model-filled output" badgeLabel="Experimental output · unvalidated" hideModeSwitcher canvasHeight="h-[340px] sm:h-[380px]" windowStart={windowStart} windowSize={windowSize} />
          </div> : <InteractiveDnaHelix sequence={sequence} maskedPositions={maskedPositions} isReconstructed={false} isReconstructing={isReconstructing} windowStart={windowStart} windowSize={windowSize} />}
        </section>}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.72fr)]">
          <section aria-labelledby="source-heading" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5">
              <h2 id="source-heading" className="text-lg font-semibold text-slate-950">Sequence input</h2>
              <p className="mt-1 text-sm text-slate-600">Choose a FASTA file or paste a sequence. Input is parsed in this browser; it is sent to the configured inference service only when you run a method.</p>
            </div>
            <div>
              <FieldLabel htmlFor="fasta-file">Upload FASTA file</FieldLabel>
              <input id="fasta-file" type="file" accept=".fa,.fasta,.fna,.fas,.txt,text/plain" onChange={handleFile} className="block w-full cursor-pointer rounded-lg border border-slate-300 bg-white text-sm text-slate-700 file:mr-4 file:border-0 file:bg-teal-800 file:px-4 file:py-2.5 file:font-semibold file:text-white hover:file:bg-teal-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700" />
              <p className="mt-2 text-xs text-slate-600">FASTA records may contain A, C, G, T, IUPAC ambiguity symbols, and N.</p>
            </div>

            <button type="button" onClick={loadAncientReadExample} disabled={loadingExample} className="mt-5 rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 disabled:cursor-wait disabled:opacity-60">{loadingExample ? "Loading mammoth data…" : "Load mammoth data"}</button>
            {exampleLoaded && <p role="status" className="mt-2 text-sm font-medium text-emerald-800">Mammoth read loaded · {sequence.length} bp · {maskedPositions.size} demo bases hidden.</p>}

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
            <p className="mt-3 text-sm leading-6 text-slate-700">Experimental CNN + BiGRU base-filling model. Held-out synthetic masked-base score: {neuralBenchmarkAccuracy}; not validated on ancient reads and not a species classifier. {modelAvailable ? `Connected on ${modelDevice || "the local service"}.` : "Start the local Python service to run it."}</p>
            <button type="button" onClick={runReconstruction} disabled={!modelAvailable || !sequence || isReconstructing} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-800 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">
              {isReconstructing ? <><LoaderCircle className="h-4 w-4 animate-spin" /> Running baseline…</> : <><Play className="h-4 w-4" /> Run experimental baseline</>}
            </button>
            {!modelAvailable && <p className="mt-2 text-xs text-slate-600">For local testing, start the backend using the instructions in README. A public deployment needs a separately hosted inference service and its URL configured.</p>}
            {reconstructionError && <p role="alert" className="mt-3 flex gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900"><AlertCircle className="h-4 w-4 shrink-0" />{reconstructionError}</p>}
            {reconstructionOutput && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">Filled {reconstructionOutput.totalRepairedBases.toLocaleString()} unknown positions. Mean model score: {reconstructionOutput.overallConfidence === null ? "not available" : `${reconstructionOutput.overallConfidence.toFixed(1)}%`}. This probability is uncalibrated and is not an accuracy estimate.</div>}
            {referenceOptions.length > 0 && (
              <div className="mt-5 border-t border-teal-900/10 pt-4">
                <p className="text-sm font-semibold text-slate-900">Reference-first hybrid</p>
                <div className="mt-3">
                  <FieldLabel htmlFor="reference-species">Target taxon for relative comparison</FieldLabel>
                  <StyledDropdown id="reference-species" value={selectedReferenceSpecies} onChange={(value) => { runVersion.current += 1; setSelectedReferenceSpecies(value); setReferenceCandidate(null); if (reconstructionOutput) saveRun(getDisplayedInputSequence(), { neural: reconstructionOutput, reference: undefined, maskedTruth: getMaskedTruth() }); else clearSavedRun(); }} options={referenceOptions} />
                </div>
                <button type="button" onClick={runReferenceCandidate} disabled={!sequence || isReconstructing} className="mt-3 w-full rounded-lg border border-teal-800 bg-white px-4 py-2.5 text-sm font-semibold text-teal-900 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50">Run reference-first hybrid</button>
                {referenceError && <p role="alert" className="mt-2 text-xs text-rose-800">{referenceError}</p>}
                {referenceCandidate && <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs leading-5 text-slate-800"><p className="font-semibold">Candidate based on {referenceCandidate.livingRelative}</p><p>Reference: {referenceCandidate.referenceAccession} · aligned coverage {referenceCandidate.alignmentCoveragePercent.toFixed(1)}% · identity on visible bases {referenceCandidate.alignmentIdentityPercent.toFixed(1)}% · copied {referenceCandidate.basesTransferred} bases · neural fallback {referenceCandidate.neuralFallbackPositions?.length ?? 0} · unresolved {referenceCandidate.unresolvedPositions.length}.</p><details className="mt-2 rounded border border-sky-200 bg-white p-2"><summary className="cursor-pointer font-semibold">View candidate sequence</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px]">{referenceCandidate.candidateSequence.match(/.{1,80}/g)?.join("\n")}</pre></details><p className="mt-2">This is a computational candidate, not an ancestral prediction. The neural fallback is unvalidated.</p></div>}
              </div>
            )}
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
              {records.length > 0 && <button type="button" onClick={clearWorkspace} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Clear</button>}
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
                    <StyledDropdown id="window-size" ariaLabelledBy="window-size-label" widthClass="w-36" value={String(windowSize)} onChange={(value) => { setWindowSize(Number(value)); setWindowStart(0); }} options={WINDOW_SIZES.map((size) => ({ value: String(size), label: `${size} bases` }))} />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-medium tabular-nums text-slate-700">Positions {sequence.length ? `${windowStart + 1}–${rangeEnd}` : "0"} of {sequence.length.toLocaleString()}</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setWindowStart(Math.max(0, windowStart - windowSize))} disabled={!canPrevious} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-45">Previous</button>
                    <button type="button" onClick={() => setWindowStart(Math.min(Math.max(0, sequence.length - 1), windowStart + windowSize))} disabled={!canNext} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-45">Next</button>
                  </div>
                </div>

                <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 bg-white p-3" aria-label="Scrollable DNA sequence window">
                  <div className="flex min-w-max gap-1.5" role="list" aria-label={`Bases at positions ${windowStart + 1} to ${rangeEnd}`}>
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

              <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.7fr)]">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="font-semibold text-slate-950">Experimental masking</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600">Select a 1-based region of known A/C/G/T bases. The page keeps the original letters to score your hidden positions; orange N marks the input sent for reconstruction, not a prediction.</p>
                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    <div><FieldLabel htmlFor="mask-start">Start position</FieldLabel><input id="mask-start" type="number" min="1" max={sequence.length} value={maskStart} onChange={(event) => setMaskStart(event.target.value)} style={{ colorScheme: "light" }} className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20" /></div>
                    <div><FieldLabel htmlFor="mask-end">End position</FieldLabel><input id="mask-end" type="number" min="1" max={sequence.length} value={maskEnd} onChange={(event) => setMaskEnd(event.target.value)} style={{ colorScheme: "light" }} className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20" /></div>
                    <button type="button" onClick={applyMask} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">Mask region</button>
                    <button type="button" onClick={() => { setMaskedPositions(new Set()); setMaskError(""); setReconstructionOutput(null); setReferenceCandidate(null); clearSavedRun(); }} disabled={maskedPositions.size === 0} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45">Restore all</button>
                  </div>
                  {maskError && <p role="alert" className="mt-3 text-sm text-rose-800">{maskError}</p>}
                  <p className="mt-3 text-xs text-slate-600">{maskedPositions.size.toLocaleString()} artificially masked position{maskedPositions.size === 1 ? "" : "s"} · N in gray is naturally present in the input.</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <h3 className="font-semibold text-slate-950">Reconstruction results</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">No model output is available yet. Masking only hides selected bases; it does not predict replacements.</p>
                  {reconstructionOutput ? (
                    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
                      <p className="font-semibold">Experimental CNN + BiGRU output</p>
                      <p className="mt-1">Filled {reconstructionOutput.totalRepairedBases.toLocaleString()} unknown positions. The model score is uncalibrated. In held-out synthetic masking, the checkpoint scored {neuralBenchmarkAccuracy}; no real ancient-read accuracy has been measured.</p>
                      <details className="mt-3 rounded-lg border border-amber-300 bg-white p-3">
                        <summary className="cursor-pointer font-semibold">View predicted sequence</summary>
                        <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap break-all font-mono text-xs text-slate-800">{reconstructionOutput.reconstructedSequence.match(/.{1,80}/g)?.join("\n")}</pre>
                      </details>
                      {exampleLoaded && <div className="mt-4 grid gap-4 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-center">
                        <Image src="/media/species/ai_mammoth.jpg" alt="AI-generated illustration of a woolly mammoth in a snowy landscape" width={1280} height={853} className="h-32 w-full rounded-md bg-slate-100 object-cover object-center sm:h-24" />
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wide text-teal-800">AI-generated sample artwork</p>
                          <p className="font-semibold text-slate-900">Krestovka mammoth</p>
                          <p className="text-xs leading-5 text-slate-600">Shown because this archive read is labeled mammoth. The model fills DNA letters; it does not identify the animal.</p>
                        </div>
                      </div>}
                      <Link href="/results" className="mt-3 inline-flex items-center gap-1 font-semibold text-teal-900 underline underline-offset-2">View this run’s comparison <ArrowRight className="h-3.5 w-3.5" /></Link>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-5 text-sm leading-6 text-slate-600">Mask a known region or load a sequence containing N, then use the experimental baseline above. It predicts unknowns from local sequence context.</div>
                  )}
                  {referenceCandidate && <p className="mt-3 text-xs leading-5 text-slate-700">A separate relative-based candidate is also available above. It copies from {referenceCandidate.livingRelative} and leaves unaligned positions unknown.</p>}
                </div>
              </div>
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

