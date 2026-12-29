import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock3, Gauge, Orbit, Rocket, X } from 'lucide-react';

export const INTRO_DISMISSED_KEY = 'chronohorizon-intro-dismissed-v1';

interface IntroModalProps {
  open: boolean;
  onClose: () => void;
}

export default function IntroModal({ open, onClose }: IntroModalProps) {
  const [dontShowAgain, setDontShowAgain] = useState(
    () => window.localStorage.getItem(INTRO_DISMISSED_KEY) === 'true',
  );

  if (!open) return null;

  const updatePreference = (checked: boolean) => {
    setDontShowAgain(checked);
    if (checked) window.localStorage.setItem(INTRO_DISMISSED_KEY, 'true');
    else window.localStorage.removeItem(INTRO_DISMISSED_KEY);
  };

  return createPortal(
    <div className="pointer-events-auto fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[#02030a]/75 p-4 backdrop-blur-md">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="intro-title"
        className="my-auto w-full max-w-2xl rounded-3xl border border-white/15 bg-slate-950/85 p-5 shadow-[0_24px_100px_rgba(0,0,0,0.65)] backdrop-blur-2xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="intro-title" className="mt-1 text-2xl font-semibold tracking-wide text-white sm:text-3xl">
              ChronoHorizon
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Real-time relativistic spacetime lab exploring gravitational time dilation, stellar collapse, and Schwarzschild geometry.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full border border-white/10 bg-white/5 p-2 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close quick guide"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
          <GuideCard icon={<Clock3 size={16} />} title="TIME DILATION">
            <>
              <span>Compare live Earth vs. Probe clock drift using the Schwarzschild metric:</span>
              <span className="mt-1.5 block overflow-x-auto whitespace-nowrap rounded-md border border-white/10 bg-black/20 px-2 py-1 text-center font-mono text-[10px] text-cyan-100">
                t₀ = t_f √(1 - 2GM/rc²)
              </span>
            </>
          </GuideCard>
          <GuideCard icon={<Orbit size={16} />} title="STELLAR COLLAPSE">
            Scrub mass past the Schwarzschild radius (r_s = 2GM/c²) in Black Hole Lab, or inspect wormhole geometry.
          </GuideCard>
          <GuideCard icon={<Gauge size={16} />} title="SPATIAL TELEMETRY">
            Select bodies to inspect live telemetry, or toggle optional HAND CONTROL (EMA-smoothed MediaPipe tracking).
          </GuideCard>
        </div>

        <div className="mt-5 flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-400">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(event) => updatePreference(event.target.checked)}
              className="h-3.5 w-3.5 accent-slate-400 opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
            />
            Don&apos;t show again
          </label>
          <button
            onClick={onClose}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-300 to-teal-300 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:brightness-110"
          >
            <Rocket size={15} />
            Launch Simulation
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}

function GuideCard({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-white/10 bg-white/[0.045] p-3.5">
      <div className="flex items-center gap-2 text-cyan-200">
        {icon}
        <h3 className="text-xs font-semibold uppercase tracking-wide text-white">{title}</h3>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">{children}</p>
    </article>
  );
}
