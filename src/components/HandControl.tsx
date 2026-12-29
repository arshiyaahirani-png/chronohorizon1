import { Hand, X } from 'lucide-react';
import { useOptionalHandControl } from '../hooks/useOptionalHandControl.ts';

export default function HandControl() {
  const { enabled, setEnabled, state, message, gesture, target, retry } = useOptionalHandControl();
  const stateColor = state === 'active'
    ? 'text-emerald-400'
    : state === 'fallback'
      ? 'text-rose-400'
      : 'text-cyan-300';

  return (
    <div className="pointer-events-none fixed bottom-[82px] right-3 z-40 w-[210px] min-w-fit max-w-[calc(100vw-24px)] sm:bottom-[82px] sm:right-4">
      <div className="pointer-events-auto rounded-lg border border-cyan-400/25 bg-black/75 px-2.5 py-2 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-3 whitespace-nowrap">
          <div className="flex min-w-fit items-center gap-1.5 whitespace-nowrap">
            <Hand size={12} className="shrink-0 text-cyan-300" />
            <span className="min-w-fit whitespace-nowrap text-[10px] font-semibold uppercase tracking-wide text-cyan-100">HAND CONTROL</span>
          </div>
          <button
            onClick={() => setEnabled(!enabled)}
            className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-bold ${enabled ? 'bg-emerald-400/20 text-emerald-200' : 'bg-white/10 text-slate-300 hover:bg-cyan-500/20 hover:text-white'}`}
            aria-label={enabled ? 'Disable Hand Control' : 'Enable Hand Control'}
          >
            {enabled ? 'ON' : 'ENABLE'}
          </button>
        </div>
        {enabled && (
          <div className="mt-1.5 space-y-0.5 font-mono text-[9px]">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">STATUS</span>
              <span className={stateColor}>{state.toUpperCase()}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">GESTURE</span>
              <span className="text-emerald-300">{gesture}</span>
            </div>
            {target !== 'NONE' && (
              <div className="truncate text-right text-amber-300">{target}</div>
            )}
            {message && (
              <div role="status" className={`leading-relaxed ${state === 'fallback' ? 'text-rose-200/90' : 'text-slate-400'}`}>
                {message}
              </div>
            )}
            {state === 'fallback' && (
              <button
                onClick={retry}
                className="mt-1 flex w-full items-center justify-center gap-1 rounded bg-white/10 px-2 py-1 text-[9px] text-slate-200 hover:bg-white/15"
              >
                <X size={10} /> Retry Camera
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
