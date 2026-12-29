import {
  CelestialBody,
  surfaceGravity,
  escapeVelocity,
  localClockSpeed,
  EARTH_MASS,
  EARTH_RADIUS,
  formatMass,
  formatRadius,
  formatGravity,
  formatEscape,
  formatClock,
} from '../data/bodies';
import { Gauge, Rocket, Hourglass, Scale, Ruler, X } from 'lucide-react';

interface Props {
  body: CelestialBody;
  collapseProgress: number;
  onCollapseChange: (progress: number) => void;
  onClose: () => void;
}

function Row({ icon: Icon, label, value, accent }: { icon: typeof Gauge; label: string; value: string; accent?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 border-b border-white/5 last:border-0">
      <div className="flex items-center gap-2.5 text-slate-400">
        <Icon size={15} style={{ color: accent ?? '#67e8f9' }} />
        <span className="text-[11px] uppercase tracking-[0.15em]">{label}</span>
      </div>
      <div className="font-mono text-sm text-slate-100 tabular-nums text-right">{value}</div>
    </div>
  );
}

export default function TelemetryPanel({ body, collapseProgress, onCollapseChange, onClose }: Props) {
  const g = surfaceGravity(body.massKg, body.radiusM);
  const v = escapeVelocity(body.massKg, body.radiusM);
  const clock = localClockSpeed(body.massKg, body.radiusM);
  const earthClock = localClockSpeed(EARTH_MASS, EARTH_RADIUS);
  const slowerPct = Math.abs((earthClock - clock) * 100);
  const collapseStage = collapseProgress < 25
    ? 'Main Sequence'
    : collapseProgress < 50
      ? 'Red Giant'
      : collapseProgress < 75
        ? 'Core Collapse'
        : 'Event Horizon';

  return (
    <div
      data-hud-interactive="true"
      className="absolute right-3 top-3 z-20 max-h-[calc(100vh-160px)] w-[330px] max-w-[calc(50vw-24px)] overflow-y-auto overflow-x-hidden rounded-xl border border-cyan-400/25 bg-black/65 backdrop-blur-xl shadow-[0_0_40px_rgba(34,211,238,0.12)]"
      role="dialog"
      aria-label={`${body.name} telemetry`}
    >
      <div className="h-px w-full bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent" />
      <div className="flex items-start justify-between px-4 pt-4 pb-2">
        <div>
          <div className="text-lg font-semibold text-white tracking-wide">{body.name}</div>
          <div className="text-[11px] uppercase tracking-[0.2em] text-cyan-300/80">{body.classification}</div>
        </div>
        <button
          onClick={onClose}
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          aria-label="Close panel"
        >
          <X size={16} />
        </button>
      </div>

      <p className="px-4 pb-3 text-xs leading-relaxed text-slate-400">{body.description}</p>

      {body.luminous && (
        <section className="mx-4 mb-4 rounded-lg border border-orange-400/20 bg-orange-500/10 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-orange-200">Stellar Collapse</span>
            <span className="font-mono text-[10px] text-orange-100">{collapseStage}</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={collapseProgress}
            onChange={(event) => onCollapseChange(Number(event.target.value))}
            className="mt-2 w-full accent-orange-400"
            aria-label={`Collapse ${body.name} into a black hole`}
          />
          <div className="flex justify-between font-mono text-[9px] text-slate-500">
            <span>STAR</span>
            <span>{collapseProgress}%</span>
            <span>BLACK HOLE</span>
          </div>
        </section>
      )}

      <div className="px-4 pb-4">
        <Row icon={Scale} label="Mass" value={formatMass(body.massKg)} />
        <Row icon={Ruler} label="Radius" value={formatRadius(body.radiusM)} />
        <Row icon={Gauge} label="Surface Gravity" value={formatGravity(g)} />
        <Row icon={Rocket} label="Escape Velocity" value={formatEscape(v)} />
        <Row
          icon={Hourglass}
          label="Local Clock Speed"
          value={formatClock(clock)}
          accent={clock < earthClock - 1e-12 ? '#fbbf24' : '#67e8f9'}
        />
        <div className="mt-3 rounded-lg bg-cyan-500/10 border border-cyan-400/15 px-3 py-2 text-[11px] leading-relaxed text-cyan-100/80">
          {slowerPct < 1e-7
            ? `Gravitational time dilation on ${body.name} is negligible \u2014 surface clocks tick essentially in sync with Earth\u2019s.`
            : `Due to gravitational time dilation, clocks on ${body.name} run ${slowerPct.toPrecision(3)}% ${clock < earthClock ? 'slower' : 'faster'} than distant clocks \u2014 and a hair ${clock < earthClock ? 'slower' : 'faster'} than on Earth.`}
        </div>
      </div>
    </div>
  );
}
