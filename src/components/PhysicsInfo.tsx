import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Atom, X } from 'lucide-react';

export default function PhysicsInfo({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/10 bg-black/50 text-[11px] font-medium tracking-wide text-slate-200 backdrop-blur-xl transition-colors hover:bg-white/10 ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-1.5'
        }`}
        aria-label="Physics and limitations"
      >
        <Atom size={13} />
        Physics
      </button>
      {open && createPortal(
        <div className="pointer-events-auto fixed inset-0 z-[110] flex items-center justify-center bg-[#02030a]/70 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="physics-title"
            className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-950/90 p-5 shadow-[0_24px_100px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-cyan-300">Physics & limitations</p>
                <h2 id="physics-title" className="mt-1 text-lg font-semibold text-white">Gravitational time dilation</h2>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="rounded-full border border-white/10 bg-white/5 p-2 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                aria-label="Close physics information"
              >
                <X size={15} />
              </button>
            </div>
            <div className="mt-4 rounded-xl border border-cyan-300/15 bg-cyan-950/25 px-3 py-3 text-center">
              <code className="text-sm font-semibold text-cyan-100 sm:text-base">
                t₀ = t<sub>f</sub> √(1 − 2GM / (r c²))
              </code>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-300">
              For a static observer outside a spherical, non-rotating mass, this Schwarzschild relation gives the local clock rate relative to a distant observer.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Visual body sizes, distances, collapse effects, and lensing-like rings are scaled or illustrative for clarity. This demo does not solve full general-relativistic photon paths or perform raytracing.
            </p>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
