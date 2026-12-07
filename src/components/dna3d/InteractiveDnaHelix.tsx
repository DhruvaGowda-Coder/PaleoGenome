"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RotateCw, ZoomIn, ZoomOut, AlertTriangle, CheckCircle2, Pause, Play } from "lucide-react";

interface BaseInfo {
  index: number;
  base: string;
  isMasked: boolean;
  isRepaired: boolean;
  confidence?: number;
}

export interface InteractiveDnaHelixProps {
  sequence: string; // The active DNA sequence
  maskedPositions: Set<number>;
  reconstructedSequence?: string;
  referenceSequence?: string;
  isReconstructed: boolean;
  isReconstructing: boolean;
  windowStart?: number;
  windowSize?: number;
  forceMode?: "damaged" | "reconstructed" | "reference";
  title?: string;
  badgeLabel?: string;
  hideModeSwitcher?: boolean;
  canvasHeight?: string;
}

const BASE_COLORS: Record<string, number> = {
  A: 0x059669, // Emerald Green
  T: 0xe11d48, // Rose Red
  G: 0xd97706, // Amber
  C: 0x0284c7, // Sky Blue
  N: 0xdc2626, // Red Warning for Damaged
};

const COMPLEMENTS: Record<string, string> = {
  A: "T",
  T: "A",
  C: "G",
  G: "C",
  N: "N",
};

export function InteractiveDnaHelix({
  sequence,
  maskedPositions,
  reconstructedSequence,
  referenceSequence,
  isReconstructed,
  isReconstructing,
  windowStart = 0,
  windowSize = 80,
  forceMode,
  title,
  badgeLabel,
  hideModeSwitcher = false,
  canvasHeight,
}: InteractiveDnaHelixProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const autoRotateRef = useRef(true);
  const [viewMode, setViewMode] = useState<"damaged" | "reconstructed" | "reference">("damaged");

  const activeViewMode = forceMode || viewMode;

  // Automatically select reconstructed view when reconstruction completes (if not forced)
  useEffect(() => {
    if (forceMode) return;
    if (isReconstructed) {
      setViewMode("reconstructed");
    } else {
      setViewMode("damaged");
    }
  }, [isReconstructed, forceMode]);

  const toggleAutoRotate = () => {
    setAutoRotate((prev) => {
      const next = !prev;
      autoRotateRef.current = next;
      return next;
    });
  };

  // Three.js refs
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const helixGroupRef = useRef<THREE.Group | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const previousMousePositionRef = useRef({ x: 0, y: 0 });

  // Keep the rendered fragment short enough to fit the canvas on phones and desktops.
  // The sequence viewer still controls navigation; the helix shows a readable 3D slice.
  const sliceSize = Math.min(windowSize, 32);
  const startIdx = Math.min(windowStart, Math.max(0, sequence.length - sliceSize));
  const displayLength = Math.min(sequence.length - startIdx, sliceSize);
  const activeSeq = sequence.slice(startIdx, startIdx + displayLength);
  const reconSeq = reconstructedSequence
    ? reconstructedSequence.slice(startIdx, startIdx + displayLength)
    : null;
  const refSeq = referenceSequence
    ? referenceSequence.slice(startIdx, startIdx + displayLength)
    : null;

  useEffect(() => {
    if (!mountRef.current) return;

    // Clean, crisp light theme 3D scene (NO fog so zoom-out never dims or blurs)
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color(0xf1f5f9); // Clean slate-100 background

    // Camera
    const width = mountRef.current.clientWidth || 600;
    const height = mountRef.current.clientHeight || 400;
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(0, 0, 38);
    cameraRef.current = camera;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Lights balanced for light theme
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
    scene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0x0f766e, 1.8);
    dirLight1.position.set(20, 30, 20);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x0369a1, 1.4);
    dirLight2.position.set(-20, -20, -10);
    scene.add(dirLight2);

    const pointLight = new THREE.PointLight(0xffffff, 1.5, 50);
    pointLight.position.set(0, 0, 15);
    scene.add(pointLight);

    // Create Helix Group
    const helixGroup = new THREE.Group();
    scene.add(helixGroup);
    helixGroupRef.current = helixGroup;

    // Mouse Interaction for 3D rotation
    const dom = renderer.domElement;

    const onMouseDown = (e: MouseEvent) => {
      isDraggingRef.current = true;
      previousMousePositionRef.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current || !helixGroupRef.current) return;
      const deltaX = e.clientX - previousMousePositionRef.current.x;
      const deltaY = e.clientY - previousMousePositionRef.current.y;

      helixGroupRef.current.rotation.y += deltaX * 0.008;
      helixGroupRef.current.rotation.x += deltaY * 0.008;

      previousMousePositionRef.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseUp = () => {
      isDraggingRef.current = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!cameraRef.current) return;
      cameraRef.current.position.z = Math.min(65, Math.max(18, cameraRef.current.position.z + e.deltaY * 0.04));
    };

    dom.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    // Window Resize
    const handleResize = () => {
      if (!mountRef.current || !rendererRef.current || !cameraRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = mountRef.current.clientHeight;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    // Animation Loop
    let clock = new THREE.Clock();
    const animate = () => {
      animFrameRef.current = requestAnimationFrame(animate);
      const delta = clock.getDelta();

      if (helixGroupRef.current && autoRotateRef.current && !isDraggingRef.current) {
        helixGroupRef.current.rotation.y += delta * 0.45;
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      window.removeEventListener("resize", handleResize);
      dom.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      dom.removeEventListener("wheel", onWheel);
      if (mountRef.current && renderer.domElement) {
        mountRef.current.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  // Re-build DNA 3D Geometry
  useEffect(() => {
    if (!helixGroupRef.current || !sceneRef.current) return;

    const group = helixGroupRef.current;
    while (group.children.length > 0) {
      const obj = group.children[0];
      group.remove(obj);
      if ((obj as any).geometry) (obj as any).geometry.dispose();
      if ((obj as any).material) {
        if (Array.isArray((obj as any).material)) {
          (obj as any).material.forEach((m: any) => m.dispose());
        } else {
          (obj as any).material.dispose();
        }
      }
    }

    const numBases = displayLength;
    if (numBases === 0) return;

    const radius = 4.2;
    const pitch = 0.72;
    const anglePerBase = 0.58;
    const totalHeight = numBases * pitch;
    const startY = -totalHeight / 2;

    const sphereGeom = new THREE.SphereGeometry(0.35, 16, 16);
    const brokenSphereGeom = new THREE.DodecahedronGeometry(0.28, 0);

    // Backbone materials - vibrant and clean for light theme
    const backboneMat1 = new THREE.MeshStandardMaterial({
      color: 0x0f766e,
      metalness: 0.4,
      roughness: 0.25,
    });
    const backboneMat2 = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      metalness: 0.4,
      roughness: 0.25,
    });

    const brokenBackboneMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      metalness: 0.2,
      roughness: 0.6,
    });

    const pointsStrand1: THREE.Vector3[] = [];
    const pointsStrand2: THREE.Vector3[] = [];

    for (let i = 0; i < numBases; i++) {
      const angle = i * anglePerBase;
      const y = startY + i * pitch;

      const x1 = Math.cos(angle) * radius;
      const z1 = Math.sin(angle) * radius;

      const x2 = Math.cos(angle + Math.PI) * radius;
      const z2 = Math.sin(angle + Math.PI) * radius;

      const pos1 = new THREE.Vector3(x1, y, z1);
      const pos2 = new THREE.Vector3(x2, y, z2);

      pointsStrand1.push(pos1);
      pointsStrand2.push(pos2);

      const globalPos = startIdx + i;
      const rawBase = activeSeq[i] || "N";
      const isMasked = maskedPositions.has(globalPos) || rawBase === "N";

      const isReferenceMode = activeViewMode === "reference" && !!refSeq;
      const isReconMode = activeViewMode === "reconstructed" && !!reconSeq;

      let effectiveBase = rawBase;
      let isBroken = false;
      let isRepaired = false;

      if (isReferenceMode && refSeq) {
        effectiveBase = refSeq[i] || "A";
        isBroken = false;
      } else if (isReconMode && reconSeq) {
        isRepaired = isMasked;
        effectiveBase = isRepaired ? reconSeq[i] || "A" : rawBase;
        isBroken = false;
      } else {
        isBroken = isMasked;
        effectiveBase = rawBase;
      }

      const complementBase = COMPLEMENTS[effectiveBase] || "A";

      // Backbone Spheres
      const bMesh1 = new THREE.Mesh(
        isBroken ? brokenSphereGeom : sphereGeom,
        isBroken ? brokenBackboneMat : backboneMat1
      );
      bMesh1.position.copy(pos1);
      group.add(bMesh1);

      const bMesh2 = new THREE.Mesh(
        isBroken ? brokenSphereGeom : sphereGeom,
        isBroken ? brokenBackboneMat : backboneMat2
      );
      bMesh2.position.copy(pos2);
      group.add(bMesh2);

      // Base Pair Rungs
      if (isBroken) {
        const gapMat = new THREE.MeshStandardMaterial({
          color: 0xdc2626,
          roughness: 0.6,
        });

        // Left stump
        const leftEnd = pos1.clone().lerp(pos2, 0.3);
        const leftDist = pos1.distanceTo(leftEnd);
        const leftCylGeom = new THREE.CylinderGeometry(0.12, 0.12, leftDist, 8);
        const leftCyl = new THREE.Mesh(leftCylGeom, gapMat);
        leftCyl.position.copy(pos1.clone().add(leftEnd).multiplyScalar(0.5));
        leftCyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), leftEnd.clone().sub(pos1).normalize());
        group.add(leftCyl);

        // Right stump
        const rightStart = pos1.clone().lerp(pos2, 0.7);
        const rightDist = rightStart.distanceTo(pos2);
        const rightCylGeom = new THREE.CylinderGeometry(0.12, 0.12, rightDist, 8);
        const rightCyl = new THREE.Mesh(rightCylGeom, gapMat);
        rightCyl.position.copy(rightStart.clone().add(pos2).multiplyScalar(0.5));
        rightCyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pos2.clone().sub(rightStart).normalize());
        group.add(rightCyl);

        // Warning Floating Particle in the gap
        const particleGeom = new THREE.SphereGeometry(0.2, 8, 8);
        const particleMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
        const particle = new THREE.Mesh(particleGeom, particleMat);
        particle.position.copy(pos1.clone().lerp(pos2, 0.5));
        group.add(particle);
      } else {
        const midPoint = pos1.clone().lerp(pos2, 0.5);

        // Left half
        const leftColor = BASE_COLORS[effectiveBase] || 0x059669;
        const leftMat = new THREE.MeshStandardMaterial({
          color: leftColor,
          metalness: 0.3,
          roughness: 0.3,
        });

        const half1Dist = pos1.distanceTo(midPoint);
        const half1Geom = new THREE.CylinderGeometry(0.18, 0.18, half1Dist, 12);
        const half1Mesh = new THREE.Mesh(half1Geom, leftMat);
        half1Mesh.position.copy(pos1.clone().add(midPoint).multiplyScalar(0.5));
        half1Mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), midPoint.clone().sub(pos1).normalize());
        group.add(half1Mesh);

        // Right half
        const rightColor = BASE_COLORS[complementBase] || 0xe11d48;
        const rightMat = new THREE.MeshStandardMaterial({
          color: rightColor,
          metalness: 0.3,
          roughness: 0.3,
        });

        const half2Dist = midPoint.distanceTo(pos2);
        const half2Geom = new THREE.CylinderGeometry(0.18, 0.18, half2Dist, 12);
        const half2Mesh = new THREE.Mesh(half2Geom, rightMat);
        half2Mesh.position.copy(midPoint.clone().add(pos2).multiplyScalar(0.5));
        half2Mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pos2.clone().sub(midPoint).normalize());
        group.add(half2Mesh);

        // Hydrogen Bond Joint in center
        const jointGeom = new THREE.SphereGeometry(0.22, 12, 12);
        const jointMat = new THREE.MeshStandardMaterial({
          color: isRepaired ? 0x059669 : 0x64748b,
          metalness: 0.4,
          roughness: 0.2,
        });
        const jointMesh = new THREE.Mesh(jointGeom, jointMat);
        jointMesh.position.copy(midPoint);
        group.add(jointMesh);
      }
    }

    // Connect strands with smooth 3D curves
    if (pointsStrand1.length > 2) {
      const curve1 = new THREE.CatmullRomCurve3(pointsStrand1);
      const tubeGeom1 = new THREE.TubeGeometry(curve1, numBases * 3, 0.12, 8, false);
      const tube1 = new THREE.Mesh(tubeGeom1, backboneMat1);
      group.add(tube1);

      const curve2 = new THREE.CatmullRomCurve3(pointsStrand2);
      const tubeGeom2 = new THREE.TubeGeometry(curve2, numBases * 3, 0.12, 8, false);
      const tube2 = new THREE.Mesh(tubeGeom2, backboneMat2);
      group.add(tube2);
    }
  }, [displayLength, activeSeq, reconSeq, refSeq, maskedPositions, isReconstructed, isReconstructing, activeViewMode]);

  const handleZoom = (direction: "in" | "out") => {
    if (!cameraRef.current) return;
    const factor = direction === "in" ? -4 : 4;
    cameraRef.current.position.z = Math.min(65, Math.max(18, cameraRef.current.position.z + factor));
  };

  const handleReset = () => {
    if (!cameraRef.current || !helixGroupRef.current) return;
    cameraRef.current.position.set(0, 0, 38);
    helixGroupRef.current.rotation.set(0, 0, 0);
  };

  return (
    <div className="relative w-full rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
      {/* 3D Header Bar - Clean Light Theme */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className={`h-3 w-3 rounded-full ${
              isReconstructing
                ? "bg-amber-500 animate-ping"
                : activeViewMode === "reference"
                ? "bg-sky-600 shadow-sm"
                : activeViewMode === "reconstructed"
                ? "bg-emerald-600 shadow-sm"
                : "bg-rose-600 shadow-sm"
            }`}
          />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-900">
            {title
              ? title
              : isReconstructing
              ? "Running prototype…"
              : activeViewMode === "reference"
              ? "3D demo reference"
              : activeViewMode === "reconstructed"
              ? "3D prototype output"
              : "3D Damaged Ancient DNA Fragment"}
          </span>
          <span className="hidden sm:inline-block rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] font-mono text-slate-700">
            Bases {startIdx + 1}–{startIdx + displayLength} of {sequence.length.toLocaleString()} bp rendered
          </span>
        </div>

        {/* 3D View Switcher (Damaged vs Reconstructed vs Real Reference) */}
        {!hideModeSwitcher && (reconstructedSequence || referenceSequence) && (
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setViewMode("damaged")}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all ${
                activeViewMode === "damaged"
                  ? "bg-rose-100 text-rose-950 border border-rose-300 font-bold"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              Damaged State
            </button>
            {reconstructedSequence && (
              <button
                type="button"
                onClick={() => setViewMode("reconstructed")}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all ${
                  activeViewMode === "reconstructed"
                    ? "bg-emerald-600 text-white shadow-sm font-bold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                Prototype output
              </button>
            )}
            {referenceSequence && (
              <button
                type="button"
                onClick={() => setViewMode("reference")}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all ${
                  activeViewMode === "reference"
                    ? "bg-sky-600 text-white shadow-sm font-bold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                Demo reference
              </button>
            )}
          </div>
        )}

        {/* Legend */}
        <div className="flex items-center gap-2.5 text-[11px] font-mono text-slate-700">
          <span className="flex items-center gap-1 font-semibold text-emerald-700">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> A
          </span>
          <span className="flex items-center gap-1 font-semibold text-rose-700">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> T
          </span>
          <span className="flex items-center gap-1 font-semibold text-amber-700">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> G
          </span>
          <span className="flex items-center gap-1 font-semibold text-sky-700">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-600" /> C
          </span>
          {activeViewMode === "damaged" && (
            <span className="flex items-center gap-1 text-rose-700 font-bold ml-1">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600 animate-pulse" /> Broken Gap (N)
            </span>
          )}
          {activeViewMode === "reconstructed" && (
            <span className="flex items-center gap-1 text-emerald-700 font-bold ml-1">
              <CheckCircle2 className="w-3 h-3 text-emerald-700" /> Repaired
            </span>
          )}
          {activeViewMode === "reference" && (
            <span className="flex items-center gap-1 text-sky-700 font-bold ml-1">
              <CheckCircle2 className="w-3 h-3 text-sky-600" /> Demo
            </span>
          )}
        </div>

        {/* Controls */}
        <div className="flex items-center gap-1.5">
          {/* PAUSE / PLAY MOTION BUTTON */}
          <button
            type="button"
            onClick={toggleAutoRotate}
            title={autoRotate ? "Pause motion" : "Play motion"}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
              autoRotate
                ? "border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100"
                : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100 shadow-sm"
            }`}
          >
            {autoRotate ? (
              <>
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Rotate</span>
              </>
            )}
          </button>
          <button
            onClick={() => handleZoom("in")}
            title="Zoom in"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => handleZoom("out")}
            title="Zoom out"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleReset}
            title="Reset 3D view"
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-mono text-slate-700 hover:bg-slate-100"
          >
            Reset
          </button>
        </div>
      </div>

      {/* 3D WebGL Canvas */}
      <div
        ref={mountRef}
        className={`relative ${canvasHeight || "h-[340px] sm:h-[400px]"} w-full cursor-grab active:cursor-grabbing bg-slate-100`}
      >
        {/* Interaction Hint Overlay */}
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1 text-[10px] font-mono text-slate-600 shadow-sm backdrop-blur-sm">
          Drag to rotate 3D helix • Scroll to zoom
        </div>

        {/* Status Callout Badge */}
        <div className="pointer-events-none absolute top-3 left-3">
          {badgeLabel ? (
            <div className="flex items-center gap-1.5 rounded-full border border-slate-300 bg-white/95 px-3 py-1 text-xs font-semibold text-slate-900 shadow-sm">
              <span>{badgeLabel}</span>
            </div>
          ) : activeViewMode === "reference" ? (
            <div className="flex items-center gap-1.5 rounded-full border border-sky-300 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-950 shadow-sm">
              <CheckCircle2 className="w-3.5 h-3.5 text-sky-600" />
              <span>Embedded demo reference</span>
            </div>
          ) : activeViewMode === "reconstructed" ? (
            <div className="flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900 shadow-sm">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Prototype output · unvalidated</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-900 shadow-sm">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 animate-pulse" />
              <span>Damaged Ancient DNA — Missing Gaps in Crimson</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
