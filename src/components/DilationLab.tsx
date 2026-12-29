import { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Satellite, Clock, Timer, Gauge, ChevronDown, ChevronUp } from 'lucide-react';
import {
  CelestialBody,
  formatLag,
  formatElapsed,
  EARTH_MASS,
  EARTH_RADIUS,
} from '../data/bodies';
import { gravitationalTimeDilation, schwarzschildRadiusM } from '../physics/schwarzschild';
import { STAR_PRESETS, type StarPresetId } from '../physics/stars';
import HorizonTelemetryCard from './HorizonTelemetryCard';

interface Props {
  body: CelestialBody | null;
  /** Probe distance in body radii. */
  probeDistance: number;
  onProbeDistanceChange: (v: number) => void;
}

const TIME_SPEEDS = [1, 100, 10000];

interface RefClockState {
  id: string;
  name: string;
  massKg: number;
  radiusM: number;
}

const REF_CLOCKS: RefClockState[] = [
  { id: 'earth', name: 'Earth Reference', massKg: EARTH_MASS, radiusM: EARTH_RADIUS },
  { id: 'jupiter', name: 'Jupiter Reference', massKg: 1.898e27, radiusM: 6.9911e7 },
];

export default function DilationLab({ body, probeDistance, onProbeDistanceChange }: Props) {
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [probeTime, setProbeTime] = useState(0);
  const [farTime, setFarTime] = useState(0);
  const [refTimes, setRefTimes] = useState<Record<string, number>>({ earth: 0, jupiter: 0 });
  const [selectedPresetId, setSelectedPresetId] = useState<StarPresetId | null>(null);
  const [probeRadiusInSchwarzschild, setProbeRadiusInSchwarzschild] = useState(1.2);
  const [expanded, setExpanded] = useState(false);
  const rafRef = useRef<number>();
  const lastRef = useRef<number>();

  const selectedPreset = selectedPresetId
    ? STAR_PRESETS.find((preset) => preset.id === selectedPresetId) ?? null
    : null;
  const physicsMassKg = selectedPreset?.massKg ?? body?.massKg ?? 0;
  const physicsRadiusM = selectedPreset?.radiusM ?? body?.radiusM ?? 0;
  const physicsSchwarzschildRadiusM = schwarzschildRadiusM(physicsMassKg);
  const probeRadiusM = selectedPreset
    ? physicsSchwarzschildRadiusM * probeRadiusInSchwarzschild
    : physicsRadiusM * probeDistance;
  const probePhysics = body
    ? gravitationalTimeDilation(physicsMassKg, probeRadiusM)
    : null;
  const probeFactor = probePhysics?.factor ?? 1;
  const z = probeFactor === 0 ? Number.POSITIVE_INFINITY : 1 / probeFactor - 1;

  // Reset elapsed clocks when the physical model or probe radius changes.
  useEffect(() => {
    setSelectedPresetId(null);
    setProbeRadiusInSchwarzschild(1.2);
  }, [body?.id]);

  useEffect(() => {
    setProbeTime(0);
    setFarTime(0);
    setRefTimes({ earth: 0, jupiter: 0 });
  }, [body?.id, probeDistance, selectedPresetId, probeRadiusInSchwarzschild]);

  useEffect(() => {
    if (!playing) return;
    lastRef.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.25, (now - (lastRef.current ?? now)) / 1000);
      lastRef.current = now;
      // coordinate time advances at the selected multiplier
      setRefTimes((prev) => {
        const next = { ...prev };
        for (const rc of REF_CLOCKS) {
          const f = gravitationalTimeDilation(rc.massKg, rc.radiusM).factor;
          next[rc.id] = (next[rc.id] ?? 0) + dt * speed * f;
        }
        return next;
      });
      setProbeTime((t) => t + dt * speed * probeFactor);
      setFarTime((t) => t + dt * speed);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, speed, probeFactor]);

  if (!body) return null;

  const lag = refTimes.earth - probeTime;
  const physicsModelName = selectedPreset?.name ?? body.name;
  const radiusSliderValue = selectedPreset ? probeRadiusInSchwarzschild : probeDistance;
  const radiusSliderMin = selectedPreset ? 0.5 : 1.2;
  const radiusSliderLabel = selectedPreset ? 'Probe Radius / rₛ' : 'Probe Distance';

  const selectPreset = (id: StarPresetId | null) => {
    setSelectedPresetId(id);
    setProbeRadiusInSchwarzschild(1.2);
  };

  return (
    <div data-hud-interactive="true" className="absolute left-3 bottom-20 z-20 w-[330px] max-w-[calc(50vw-24px)] sm:left-6">
      {!expanded ? (
        <button
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-cyan-400/25 bg-black/75 px-3 py-2 text-[10px] font-semibold text-slate-200 shadow-lg backdrop-blur-xl"
        >
          <Timer size={13} className="shrink-0 text-cyan-300" />
          <span className="truncate">Dilation Lab · {physicsModelName}</span>
          <span className="shrink-0 font-mono text-cyan-300">{probeFactor.toFixed(6)}×</span>
          <ChevronUp size={12} className="shrink-0" />
        </button>
      ) : (
      <div className="max-h-[calc(100vh-112px)] w-full overflow-x-hidden overflow-y-auto rounded-xl border border-cyan-400/25 bg-black/75 shadow-[0_0_40px_rgba(34,211,238,0.12)] backdrop-blur-xl">
      <div className="h-px w-full bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent" />
      <div className="flex items-center justify-between px-4 pt-3 pb-1">
        <div className="flex items-center gap-2">
          <Timer size={15} className="text-cyan-300" />
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-white/90">Dilation Lab</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setExpanded(false)}
            className="rounded-md p-1.5 text-cyan-200 transition-colors hover:bg-white/10"
            aria-label="Collapse Dilation Lab"
          >
            <ChevronDown size={14} />
          </button>
          <button
            onClick={() => setPlaying((p) => !p)}
            className="rounded-md p-1.5 text-cyan-200 transition-colors hover:bg-white/10"
            aria-label={playing ? 'Pause clocks' : 'Start clocks'}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button
            onClick={() => {
              setProbeTime(0);
              setFarTime(0);
              setRefTimes({ earth: 0, jupiter: 0 });
            }}
            className="rounded-md p-1.5 text-cyan-200 transition-colors hover:bg-white/10"
            aria-label="Reset clocks"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* time speed */}
      <div className="flex items-center gap-1 px-4 pb-2">
        <span className="text-[10px] uppercase tracking-[0.18em] text-slate-500 mr-1">Speed</span>
        {TIME_SPEEDS.map((s) => (
          <button
            key={s}
            onClick={() => setSpeed(s)}
            className={`rounded px-2 py-0.5 text-[10px] font-mono transition-colors ${
              speed === s ? 'bg-cyan-500/30 text-white' : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            {s.toLocaleString('en-US')}×
          </button>
        ))}
      </div>

      <section className="px-4 pb-2" aria-label="Physics presets">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-cyan-200">Physics Presets</span>
          <span className="truncate text-[9px] text-slate-500">
            {selectedPreset ? selectedPreset.classification : `Live body · ${body.name}`}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          <button
            onClick={() => selectPreset(null)}
            aria-pressed={!selectedPreset}
            className={`rounded-full px-2 py-1 text-[9px] font-medium ${
              !selectedPreset ? 'bg-cyan-400/20 text-cyan-100' : 'bg-white/5 text-slate-400 hover:bg-white/10'
            }`}
          >
            Live body
          </button>
          {STAR_PRESETS.map((preset) => (
            <button
              key={preset.id}
              onClick={() => selectPreset(preset.id)}
              aria-pressed={selectedPresetId === preset.id}
              title={preset.classification}
              className={`rounded-full px-2 py-1 text-[9px] font-medium ${
                selectedPresetId === preset.id
                  ? 'bg-cyan-400/20 text-cyan-100'
                  : 'bg-white/5 text-slate-400 hover:bg-white/10'
              }`}
            >
              {preset.name}
            </button>
          ))}
        </div>
        {selectedPreset && (
          <p className="mt-1.5 text-[9px] leading-relaxed text-slate-500">
            Preset telemetry is a point-mass Schwarzschild diagnostic; the displayed scene body does not change.
          </p>
        )}
      </section>

      {/* clocks */}
      <div className="px-4 pb-2 space-y-1.5">
        <ClockRow
          icon={<Satellite size={13} className="text-cyan-300" />}
          label={`Probe @ ${physicsModelName} (${selectedPreset ? `${probeRadiusInSchwarzschild.toFixed(2)} rₛ` : `${probeDistance.toFixed(1)} r`})`}
          time={probeTime}
          factor={probeFactor}
        />
        {REF_CLOCKS.map((rc) => (
          <ClockRow
            key={rc.id}
            icon={<Clock size={13} className="text-emerald-300" />}
            label={rc.name}
            time={refTimes[rc.id] ?? 0}
            factor={gravitationalTimeDilation(rc.massKg, rc.radiusM).factor}
          />
        ))}
      </div>

      {/* lag + redshift */}
      <div className="grid grid-cols-2 gap-2 px-4 pb-3">
        <div className="rounded-lg bg-amber-500/10 border border-amber-400/20 px-2.5 py-2">
          <div className="text-[9px] uppercase tracking-[0.15em] text-amber-300/80">Time Lag (vs Earth)</div>
          <div className="font-mono text-xs text-amber-100 tabular-nums mt-0.5">{formatLag(lag)}</div>
        </div>
        <div className="rounded-lg bg-fuchsia-500/10 border border-fuchsia-400/20 px-2.5 py-2">
          <div className="flex items-center gap-1 text-[9px] uppercase tracking-[0.15em] text-fuchsia-300/80">
            <Gauge size={10} /> Redshift z
          </div>
          <div className="font-mono text-xs text-fuchsia-100 tabular-nums mt-0.5">
            {z === 0 ? '0' : !Number.isFinite(z) ? '∞' : z < 1e-6 ? z.toExponential(3) : z.toFixed(9)}
          </div>
        </div>
      </div>

      <HorizonTelemetryCard
        massKg={physicsMassKg}
        radiusM={physicsRadiusM}
        probeRadiusM={probeRadiusM}
        probeClockSeconds={probeTime}
        farClockSeconds={farTime}
      />

      {/* probe distance slider */}
      <div className="border-t border-white/10 px-4 py-3">
        <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.15em] text-slate-500 mb-1.5">
          <span>{radiusSliderLabel}</span>
          <span className="font-mono text-cyan-300">
            {selectedPreset
              ? `${probeRadiusInSchwarzschild.toFixed(2)} rₛ = ${(probeRadiusM / 1000).toExponential(3)} km`
              : `${probeDistance.toFixed(1)} r = ${((body.radiusM * probeDistance) / 1000).toExponential(3)} km`}
          </span>
        </div>
        <input
          type="range"
          min={radiusSliderMin}
          max={60}
          step={selectedPreset ? 0.01 : 0.1}
          value={radiusSliderValue}
          onChange={(e) => selectedPreset
            ? setProbeRadiusInSchwarzschild(Number(e.target.value))
            : onProbeDistanceChange(Number(e.target.value))}
          className="w-full accent-cyan-400"
          aria-label={selectedPreset ? 'Probe radius in Schwarzschild radii' : 'Probe distance in body radii'}
        />
        <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
          {selectedPreset
            ? 'Scrub through the Schwarzschild horizon to inspect the clamped regime and clock-rate warning.'
            : `Drag outward to move the glowing probe away from ${body.name}. Clocks tick faster the farther out it drifts.`}
        </p>
      </div>
      </div>
      )}
    </div>
  );
}

function ClockRow({
  icon,
  label,
  time,
  factor,
}: {
  icon: React.ReactNode;
  label: string;
  time: number;
  factor: number;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5">
      <div className="flex items-center gap-2 min-w-0">
        {icon}
        <span className="text-[10px] text-slate-300 truncate">{label}</span>
      </div>
      <div className="text-right">
        <div className="font-mono text-xs text-white tabular-nums">{formatElapsed(time)}</div>
        <div className="font-mono text-[9px] text-slate-500">{factor.toFixed(9)}× rate</div>
      </div>
    </div>
  );
}
