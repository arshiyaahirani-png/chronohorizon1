import { useEffect, useRef, useState, useCallback } from 'react';
import { createLabScene, type LabBridge, type LabApi } from '../three/labScene';
import { LAB_BODIES, COLLAPSE_STAGES } from '../data/labBodies';
import { supabase } from '../lib/supabase';
import LabHandControl from './LabHandControl';
import { Hand, Volume2, VolumeX, RotateCcw } from 'lucide-react';

type FilterMode = 'optical' | 'eht' | 'jwst';

interface BlackHoleLabProps {
  onExit: () => void;
}

export default function BlackHoleLab({ onExit }: BlackHoleLabProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<LabApi | null>(null);
  const bridgeRef = useRef<LabBridge | null>(null);
  const collapseRef = useRef(0);
  const labRef = useRef<ReturnType<typeof createLabScene> | null>(null);

  const [selected, setSelected] = useState<string | null>(null);
  const [collapse, setCollapse] = useState(0);
  const [tde, setTde] = useState(false);
  const [aero, setAero] = useState(false);
  const [bhsMode, setBhsMode] = useState(false);
  const [audioOn, setAudioOn] = useState(false);
  const [filter, setFilter] = useState<FilterMode>('optical');
  const [handOn, setHandOn] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [discovered, setDiscovered] = useState<Set<string>>(new Set());
  const [clocks, setClocks] = useState({ earth: 0, probe: 0, z: 0 });

  const selectedBody = LAB_BODIES.find((b) => b.id === selected) ?? null;

  const handleSelect = useCallback((id: string | null) => {
    setSelected(id);
    if (id) {
      void supabase.from('lab_discoveries').upsert({ body_id: id });
      setDiscovered((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
    }
  }, []);

  // scene lifecycle
  useEffect(() => {
    const mount = mountRef.current!;
    const lab = createLabScene({
      mount,
      selected: null,
      onSelect: (id) => handleSelect(id),
      collapseRef,
    });
    apiRef.current = lab.api;
    bridgeRef.current = lab.bridge;
    labRef.current = lab;
    lab.registerContextLost(() => setFallback(true));

    let alive = true;
    const poll = () => {
      if (!alive) return;
      setClocks({
        earth: lab.telemetry.earthSec,
        probe: lab.telemetry.probeSec,
        z: lab.telemetry.z,
      });
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);

    return () => {
      alive = false;
      lab.dispose();
    };
  }, [handleSelect]);

  // load discoveries
  useEffect(() => {
    void supabase
      .from('lab_discoveries')
      .select('body_id')
      .then(({ data }) => {
        if (data) setDiscovered(new Set(data.map((r: { body_id: string }) => r.body_id)));
      });
  }, []);

  // push control state into the scene
  useEffect(() => {
    apiRef.current?.focus(selected);
  }, [selected]);
  useEffect(() => {
    apiRef.current?.setCollapse(collapse);
  }, [collapse]);
  useEffect(() => {
    apiRef.current?.setTde(tde);
  }, [tde]);
  useEffect(() => {
    apiRef.current?.setAero(aero);
  }, [aero]);
  useEffect(() => {
    apiRef.current?.setBhsMode(bhsMode);
  }, [bhsMode]);
  useEffect(() => {
    apiRef.current?.applyFilter(filter);
  }, [filter]);

  const toggleAudio = () => {
    const next = !audioOn;
    setAudioOn(next);
    labRef.current?.setAudioOn(next);
  };

  const fmtClock = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toFixed(1).padStart(4, '0')}s`;
  };

  const stageIdx = Math.min(3, Math.round(collapse));

  return (
    <div className="absolute inset-0">
      <div ref={mountRef} className="absolute inset-0" />

      {fallback && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#050814]">
          <div className="max-w-sm rounded-2xl border border-white/15 bg-[#0c1226]/90 p-6 text-center">
            <h3 className="text-lg font-bold text-white">WebGL Recovery Mode</h3>
            <p className="mt-1 text-sm text-slate-400">Graphics context was interrupted.</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-gradient-to-br from-blue-400 to-teal-400 px-4 py-2 font-semibold text-[#050916]"
            >
              Reload Scene
            </button>
          </div>
        </div>
      )}

      {/* top HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="pointer-events-auto rounded-2xl border border-white/15 bg-[#0c1226]/85 p-3 backdrop-blur-xl">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-white">ChronoHorizon</strong>
            <button
              onClick={onExit}
              className="rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/30"
            >
              Lab Mode — Exit to Solar System
            </button>
            <span className="rounded-full border border-blue-400/40 bg-blue-500/15 px-2.5 py-0.5 text-[11px] text-blue-200">
              Discovered: {discovered.size}/{LAB_BODIES.length}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {LAB_BODIES.map((b) => (
              <button
                key={b.id}
                onClick={() => handleSelect(b.id)}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
                  selected === b.id
                    ? 'border-transparent bg-gradient-to-br from-blue-400 to-teal-400 text-[#050916]'
                    : discovered.has(b.id)
                      ? 'border-white/15 bg-[#172246]/90 text-slate-200 hover:border-cyan-400/50'
                      : 'border-white/10 bg-[#172246]/60 text-slate-400 hover:text-white'
                }`}
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>

        <div className="pointer-events-auto min-w-[250px] rounded-2xl border border-white/15 bg-[#0c1226]/85 p-3 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-3">
            <strong className="text-white">{selectedBody?.name ?? 'Select a body'}</strong>
            <span className="font-mono text-xs text-orange-300">z = {clocks.z.toFixed(2)}</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            {selectedBody?.desc ?? 'Click a body, use the buttons, or point and pinch with hand control.'}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wide text-slate-500">Earth Clock</div>
              <div className="font-mono text-sm font-bold tabular-nums text-white">{fmtClock(clocks.earth)}</div>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wide text-slate-500">Probe Clock</div>
              <div className="font-mono text-sm font-bold tabular-nums text-cyan-300">{fmtClock(clocks.probe)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* bottom HUD */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-end justify-between gap-3 p-4">
        <div className="pointer-events-auto min-w-[300px] max-w-full rounded-2xl border border-white/15 bg-[#0c1226]/85 p-3 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Collapse Scrubber</span>
            <strong className="text-sm text-white">{COLLAPSE_STAGES[stageIdx]}</strong>
          </div>
          <input
            type="range"
            min={0}
            max={3}
            step={0.01}
            value={collapse}
            onChange={(e) => setCollapse(Number(e.target.value))}
            className="my-2 w-full accent-orange-400"
          />
          <div className="flex flex-wrap gap-1.5">
            <ToggleBtn active={bhsMode} onClick={() => setBhsMode((v) => !v)}>Black Hole Star</ToggleBtn>
            <ToggleBtn active={tde} onClick={() => setTde((v) => !v)}>TDE Stream</ToggleBtn>
            <ToggleBtn active={aero} onClick={() => setAero((v) => !v)}>Aerophysics</ToggleBtn>
            <button
              onClick={toggleAudio}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
                audioOn
                  ? 'border-transparent bg-gradient-to-br from-blue-400 to-teal-400 text-[#050916]'
                  : 'border-white/15 bg-[#172246]/90 text-slate-200 hover:border-cyan-400/50'
              }`}
            >
              {audioOn ? <Volume2 size={12} /> : <VolumeX size={12} />}
              Audio: {audioOn ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as FilterMode)}
              className="rounded-lg border border-white/15 bg-[#172246]/90 px-2 py-1.5 text-[11px] font-semibold text-slate-200"
            >
              <option value="optical">Optical</option>
              <option value="eht">EHT Radio</option>
              <option value="jwst">JWST Infrared</option>
            </select>
            <ToggleBtn active={handOn} onClick={() => setHandOn((v) => !v)}>
              <Hand size={12} /> Hand Cam: {handOn ? 'ON' : 'OFF'}
            </ToggleBtn>
            <button
              onClick={() => handleSelect(null)}
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#172246]/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-all hover:border-cyan-400/50"
            >
              <RotateCcw size={12} /> Reset View
            </button>
          </div>
        </div>

        <div className="pointer-events-auto hidden rounded-2xl border border-white/15 bg-[#0c1226]/85 p-2 backdrop-blur-xl sm:block">
          <div className="text-[10px] leading-relaxed text-slate-400">
            Palm = Orbit &bull; Fist = Hold &bull; Point = Aim &bull; Pinch = Select/Zoom
          </div>
        </div>
      </div>

      {handOn && bridgeRef.current && <LabHandControl enabled bridge={bridgeRef.current} />}
    </div>
  );
}

function ToggleBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
        active
          ? 'border-transparent bg-gradient-to-br from-blue-400 to-teal-400 text-[#050916]'
          : 'border-white/15 bg-[#172246]/90 text-slate-200 hover:border-cyan-400/50'
      }`}
    >
      {children}
    </button>
  );
}
