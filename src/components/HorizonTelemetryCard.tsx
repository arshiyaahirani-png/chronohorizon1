import { formatElapsed } from '../data/bodies';
import { gravitationalTimeDilation } from '../physics/schwarzschild';

interface HorizonTelemetryCardProps {
  massKg: number;
  radiusM: number;
  probeRadiusM: number;
  probeClockSeconds: number;
  farClockSeconds: number;
}

function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return 'Unavailable';
  if (meters < 1000) return `${meters.toLocaleString('en-US', { maximumFractionDigits: 2 })} m`;
  return `${(meters / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 })} km`;
}

export default function HorizonTelemetryCard({
  massKg,
  radiusM,
  probeRadiusM,
  probeClockSeconds,
  farClockSeconds,
}: HorizonTelemetryCardProps) {
  const telemetry = gravitationalTimeDilation(massKg, probeRadiusM);
  const regimeClass = telemetry.regime === 'exterior'
    ? 'border-emerald-300/20 bg-emerald-400/10 text-emerald-200'
    : telemetry.regime === 'invalid'
      ? 'border-rose-300/20 bg-rose-400/10 text-rose-200'
      : 'border-amber-300/20 bg-amber-400/10 text-amber-200';

  return (
    <section className="mx-4 mb-3 rounded-lg border border-cyan-300/15 bg-cyan-950/20 px-3 py-2.5" aria-label="Horizon telemetry">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[9px] font-semibold uppercase tracking-[0.16em] text-cyan-200">Horizon telemetry</h3>
        <span className={`rounded-full border px-2 py-0.5 text-[8px] font-bold uppercase tracking-wide ${regimeClass}`}>
          {telemetry.regime}
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <Metric label="Schwarzschild radius rₛ" value={formatDistance(telemetry.schwarzschildRadiusM)} />
        <Metric label="t₀ / t_f" value={`${telemetry.factor.toFixed(9)}×`} />
        <Metric label="Probe clock" value={formatElapsed(probeClockSeconds)} />
        <Metric label="Far clock" value={formatElapsed(farClockSeconds)} />
      </div>
      {telemetry.warning && (
        <p role="status" className="mt-2 rounded-md border border-amber-300/15 bg-amber-400/10 px-2 py-1.5 text-[10px] leading-relaxed text-amber-100/90">
          {telemetry.warning}
        </p>
      )}
      <p className="sr-only">Reference body radius: {formatDistance(radiusM)}.</p>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-md bg-black/25 px-2 py-1">
      <div className="text-[8px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="truncate font-mono text-[10px] text-slate-100">{value}</div>
    </div>
  );
}
