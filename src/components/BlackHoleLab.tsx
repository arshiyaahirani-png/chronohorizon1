import { useEffect, useRef, useState, useCallback } from 'react';
import { createLabScene, type LabApi } from '../three/labScene';
import { LAB_BODIES, COLLAPSE_STAGES } from '../data/labBodies';
import {
  escapeVelocity,
  formatClock,
  formatEscape,
  formatGravity,
  formatMass,
  localClockSpeed,
  surfaceGravity,
} from '../data/bodies';
import { SOLAR_MASS_KG, schwarzschildRadiusM } from '../physics/schwarzschild';
import { supabase } from '../lib/supabase';
import { ChevronDown, ChevronUp, CircleHelp, Eye, EyeOff, Hand, Volume2, VolumeX, RotateCcw } from 'lucide-react';
import PhysicsInfo from './PhysicsInfo';
import { useHandGestureCamera } from '../hooks/useHandGestureCamera.tsx';

type FilterMode = 'optical' | 'eht' | 'jwst';

interface BlackHoleLabProps {
  onExit: () => void;
  onOpenIntro: () => void;
}

function formatAstroMass(massKg: number): string {
  if (massKg >= SOLAR_MASS_KG) {
    return `${(massKg / SOLAR_MASS_KG).toLocaleString('en-US', { maximumFractionDigits: 2 })} M☉`;
  }
  return formatMass(massKg);
}

function formatDistance(meters: number): string {
  const kilometers = meters / 1000;
  if (kilometers >= 1e9) return `${(kilometers / 1e9).toLocaleString('en-US', { maximumFractionDigits: 2 })} billion km`;
  if (kilometers >= 1e6) return `${(kilometers / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 })} million km`;
  return `${kilometers.toLocaleString('en-US', { maximumFractionDigits: 2 })} km`;
}

export default function BlackHoleLab({ onExit, onOpenIntro }: BlackHoleLabProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<LabApi | null>(null);
  const collapseRef = useRef(0);
  const labRef = useRef<ReturnType<typeof createLabScene> | null>(null);

  const [selected, setSelected] = useState<string | null>(null);
  const [collapse, setCollapse] = useState(0);
  const [tde, setTde] = useState(false);
  const [aero, setAero] = useState(false);
  const [bhsMode, setBhsMode] = useState(false);
  const [audioOn, setAudioOn] = useState(false);
  const [filter, setFilter] = useState<FilterMode>('optical');
  const [wormholeMode, setWormholeMode] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [discovered, setDiscovered] = useState<Set<string>>(new Set());
  const [clocks, setClocks] = useState({
    earth: 0,
    probe: 0,
    z: 0,
    wormholeTransit: false,
    wormholeProgress: 0,
  });
  const [infoExpanded, setInfoExpanded] = useState(false);
  const [controlsExpanded, setControlsExpanded] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const { enabled: handOn, setEnabled: setHandOn } = useHandGestureCamera();

  const selectedBody = LAB_BODIES.find((b) => b.id === selected) ?? null;
  const selectedSchwarzschildRadiusM = selectedBody
    ? schwarzschildRadiusM(selectedBody.massKg)
    : 0;
  const onHorizon = !!selectedBody && ['sgr', 'm87', 'cyg', 'bhs'].includes(selectedBody.id);
  const surfaceClockRate = selectedBody && onHorizon
    ? 0
    : selectedBody
      ? localClockSpeed(selectedBody.massKg, selectedBody.radiusM)
      : 1;
  const bodyStats = selectedBody
    ? [
        { label: selectedBody.id === 'bhs' ? 'Model mass' : 'Mass', value: formatAstroMass(selectedBody.massKg) },
        { label: 'Radius', value: formatDistance(selectedBody.radiusM) },
        { label: 'Schwarzschild radius', value: formatDistance(selectedSchwarzschildRadiusM) },
        { label: 'Escape velocity', value: formatEscape(escapeVelocity(selectedBody.massKg, selectedBody.radiusM)) },
        { label: 'Surface gravity', value: formatGravity(surfaceGravity(selectedBody.massKg, selectedBody.radiusM)) },
        { label: 'Surface clock rate', value: surfaceClockRate === 0 ? '0 at event horizon' : formatClock(surfaceClockRate) },
      ]
    : [];

  const handleSelect = useCallback((id: string | null) => {
    setSelected(id);
    if (id) {
      setWormholeMode(false);
      apiRef.current?.setWormhole(false);
      void supabase.from('lab_discoveries').upsert({ body_id: id });
      setDiscovered((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
    }
  }, []);

  const setWormhole = (active: boolean) => {
    setWormholeMode(active);
    apiRef.current?.setWormhole(active);
    if (active) {
      setSelected(null);
      apiRef.current?.focusWormhole();
    }
  };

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
    labRef.current = lab;
    lab.registerContextLost(() => setFallback(true));

    let alive = true;
    const poll = () => {
      if (!alive) return;
      setClocks({
        earth: lab.telemetry.earthSec,
        probe: lab.telemetry.probeSec,
        z: lab.telemetry.z,
        wormholeTransit: lab.telemetry.wormholeTransit,
        wormholeProgress: lab.telemetry.wormholeProgress,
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

      <div className="pointer-events-none fixed inset-0 z-20">
        {!hudHidden && (
          <>
            {/* Slim, single-row top selector */}
            <div data-hud-interactive="true" className="pointer-events-auto absolute left-1/2 top-3 max-w-[calc(100vw-24px)] -translate-x-1/2">
              <div className="scrollbar-hidden flex h-10 items-center gap-1 overflow-x-auto whitespace-nowrap rounded-full border border-white/15 bg-[#0c1226]/90 px-1.5 backdrop-blur-xl">
                <button
                  onClick={onExit}
                  className="pointer-events-auto shrink-0 rounded-full px-2 py-1.5 text-[10px] font-semibold text-cyan-300 hover:bg-white/10"
                >
                  Exit Lab
                </button>
                <button
                  onClick={onOpenIntro}
                  aria-label="Open quick guide"
                  title="Quick Guide"
                  className="pointer-events-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-cyan-200 hover:bg-white/10"
                >
                  <CircleHelp size={13} />
                </button>
                <PhysicsInfo compact />
                <span className="pointer-events-none shrink-0 px-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                  Visual / Lab Modes
                </span>
                {LAB_BODIES.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => handleSelect(b.id)}
                    className={`pointer-events-auto shrink-0 rounded-full px-2.5 py-1.5 text-[10px] font-semibold transition-all ${
                      selected === b.id
                        ? 'bg-gradient-to-br from-blue-400 to-teal-400 text-[#050916]'
                        : discovered.has(b.id)
                          ? 'bg-white/10 text-slate-200 hover:bg-white/15'
                          : 'text-slate-400 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {b.name}
                  </button>
                ))}
                <button
                  onClick={() => setWormhole(!wormholeMode)}
                  aria-pressed={wormholeMode}
                  className={`pointer-events-auto shrink-0 rounded-full px-2.5 py-1.5 text-[10px] font-semibold transition-all ${
                    wormholeMode
                      ? 'bg-gradient-to-br from-fuchsia-400 to-cyan-300 text-[#050916]'
                      : 'text-fuchsia-200 hover:bg-white/10'
                  }`}
                >
                  Wormhole
                </button>
              </div>
            </div>

            {/* Collapsed info/Earth+Probe clock drawer */}
            <div data-hud-interactive="true" className="pointer-events-auto absolute left-3 top-16 sm:left-4">
              {!infoExpanded ? (
                <button
                  onClick={() => setInfoExpanded(true)}
                  className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/15 bg-[#0c1226]/90 px-3 py-2 text-[10px] font-semibold text-slate-200 backdrop-blur-xl"
                >
                  <span>{wormholeMode ? 'Einstein–Rosen Bridge' : selectedBody?.name ?? 'Body Info'}</span>
                  <span className="font-mono text-cyan-300">z {clocks.z.toFixed(2)}</span>
                  <ChevronDown size={12} />
                </button>
              ) : (
                <div className="max-h-[calc(100vh-160px)] w-[320px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl border border-white/15 bg-[#0c1226]/90 p-3 backdrop-blur-xl">
                  <div className="flex items-center justify-between">
                    <strong className="text-xs text-white">{wormholeMode ? 'Einstein–Rosen Bridge' : selectedBody?.name ?? 'Select a body'}</strong>
                    <button onClick={() => setInfoExpanded(false)} className="pointer-events-auto rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Collapse body info">
                      <ChevronUp size={14} />
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {wormholeMode
                      ? 'A modeled Einstein–Rosen bridge links two spacetime mouths. Traversable wormholes remain hypothetical; general relativity requires exotic negative-energy conditions in many proposed models.'
                      : selectedBody?.desc ?? 'Click a body, use the controls, or point and pinch with hand control.'}
                  </p>
                  {selectedBody && (
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      {bodyStats.map((stat) => (
                        <div key={stat.label} className="min-w-0 rounded-lg border border-white/10 bg-black/50 px-2 py-1.5">
                          <div className="text-[9px] uppercase tracking-wide text-slate-500">{stat.label}</div>
                          <div className="break-words font-mono text-[10px] font-semibold leading-snug text-cyan-100">{stat.value}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {wormholeMode && (
                    <div className="mt-2 rounded-lg border border-fuchsia-300/20 bg-fuchsia-950/30 px-2 py-1.5">
                      <div className="text-[9px] uppercase tracking-wide text-fuchsia-200">Bridge telemetry</div>
                      <div className="mt-0.5 font-mono text-[10px] text-white">
                        {clocks.wormholeTransit
                          ? `Transit ${(clocks.wormholeProgress * 100).toFixed(0)}% · relativistic frame`
                          : 'Two mouths linked · transit ready'}
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
                        Exotic matter is a theoretical requirement in many traversable-bridge solutions, not a confirmed material.
                      </p>
                    </div>
                  )}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-white/10 bg-black/50 px-2 py-1.5">
                      <div className="text-[9px] uppercase text-slate-500">Earth Clock</div>
                      <div className="font-mono text-xs font-bold text-white">{fmtClock(clocks.earth)}</div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/50 px-2 py-1.5">
                      <div className="text-[9px] uppercase text-slate-500">Probe Clock</div>
                      <div className="font-mono text-xs font-bold text-cyan-300">{fmtClock(clocks.probe)}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Compact collapse/control corner */}
            <div data-hud-interactive="true" className="pointer-events-auto absolute bottom-3 left-3 sm:left-4">
              {!controlsExpanded ? (
                <button
                  onClick={() => setControlsExpanded(true)}
                  className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/15 bg-[#0c1226]/90 px-3 py-2 text-[10px] font-semibold text-slate-200 backdrop-blur-xl"
                >
                  <span>Controls</span>
                  <span className="text-orange-300">{COLLAPSE_STAGES[stageIdx]}</span>
                  <ChevronUp size={12} />
                </button>
              ) : (
                <div className="w-[330px] max-w-[calc(100vw-24px)] rounded-2xl border border-white/15 bg-[#0c1226]/90 p-3 backdrop-blur-xl">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-400">Collapse Scrubber</span>
                    <button onClick={() => setControlsExpanded(false)} className="pointer-events-auto rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Collapse controls">
                      <ChevronDown size={14} />
                    </button>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs">
                    <strong className="text-white">{COLLAPSE_STAGES[stageIdx]}</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={0.01}
                    value={collapse}
                    onChange={(e) => setCollapse(Number(e.target.value))}
                    className="pointer-events-auto my-2 w-full accent-orange-400"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <ToggleBtn active={wormholeMode} onClick={() => setWormhole(!wormholeMode)}>Wormhole</ToggleBtn>
                    <button
                      onClick={() => {
                        setWormhole(true);
                        apiRef.current?.tourWormhole();
                      }}
                      className="pointer-events-auto rounded-lg border border-fuchsia-300/30 bg-fuchsia-950/40 px-2.5 py-1.5 text-[11px] font-semibold text-fuchsia-100 hover:bg-fuchsia-900/50"
                    >
                      Warp Through Wormhole
                    </button>
                    <ToggleBtn active={bhsMode} onClick={() => setBhsMode((v) => !v)}>Black Hole Star</ToggleBtn>
                    <ToggleBtn active={tde} onClick={() => setTde((v) => !v)}>TDE Stream</ToggleBtn>
                    <ToggleBtn active={aero} onClick={() => setAero((v) => !v)}>Aerophysics</ToggleBtn>
                    <button onClick={toggleAudio} className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#172246]/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200">
                      {audioOn ? <Volume2 size={12} /> : <VolumeX size={12} />} Audio
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <select
                      value={filter}
                      onChange={(e) => setFilter(e.target.value as FilterMode)}
                      className="pointer-events-auto rounded-lg border border-white/15 bg-[#172246]/90 px-2 py-1.5 text-[11px] font-semibold text-slate-200"
                    >
                      <option value="optical">Optical</option>
                      <option value="eht">EHT Radio</option>
                      <option value="jwst">JWST Infrared</option>
                    </select>
                    <ToggleBtn active={handOn} onClick={() => setHandOn(!handOn)}>
                      <Hand size={12} /> Hand Cam
                    </ToggleBtn>
                    <button
                      onClick={() => {
                        setWormhole(false);
                        handleSelect(null);
                      }}
                      className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#172246]/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200"
                    >
                      <RotateCcw size={12} /> Reset
                    </button>
                  </div>
                </div>
              )}
            </div>

          </>
        )}

        <button
          data-hud-interactive="true"
          onClick={() => setHudHidden((v) => !v)}
          className="pointer-events-auto absolute right-3 top-16 flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#0c1226]/90 px-3 text-[10px] font-semibold text-slate-200 backdrop-blur-xl sm:right-4"
          aria-label={hudHidden ? 'Show HUD' : 'Hide HUD'}
        >
          {hudHidden ? <Eye size={13} /> : <EyeOff size={13} />}
          {hudHidden ? 'Show HUD' : 'Hide HUD'}
        </button>
      </div>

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
      className={`pointer-events-auto flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
        active
          ? 'border-transparent bg-gradient-to-br from-blue-400 to-teal-400 text-[#050916]'
          : 'border-white/15 bg-[#172246]/90 text-slate-200 hover:border-cyan-400/50'
      }`}
    >
      {children}
    </button>
  );
}
