import { BODIES } from '../data/bodies';
import { Orbit, RotateCcw } from 'lucide-react';

interface Props {
  selected: string | null;
  onSelect: (id: string) => void;
  onReset: () => void;
}

export default function SelectorBar({ selected, onSelect, onReset }: Props) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center pb-4 px-3">
      <div className="scrollbar-subtle pointer-events-auto flex min-w-fit max-w-full items-center gap-0.5 overflow-x-auto overflow-y-hidden rounded-full border border-white/10 bg-black/60 px-1.5 py-1 backdrop-blur-xl shadow-[0_8px_30px_rgba(0,0,0,0.5)]">
        <div className="hidden 2xl:flex shrink-0 items-center gap-1.5 pl-2 pr-1 text-cyan-300/70">
          <Orbit size={15} />
          <span className="text-[10px] uppercase tracking-[0.25em]">ChronoHorizon</span>
        </div>
        <div className="hidden h-5 w-px shrink-0 bg-white/10 2xl:block" />
        <span className="shrink-0 px-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          Scene Bodies
        </span>
        {BODIES.map((b) => {
          const isSel = selected === b.id;
          const dot = b.glowColor ?? b.palette?.[0] ?? '#94a3b8';
          return (
            <button
              key={b.id}
              onClick={() => onSelect(b.id)}
              title={b.classification}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium tracking-wide transition-all duration-200 ${
                isSel
                  ? 'bg-cyan-500/25 text-white shadow-[inset_0_0_0_1px_rgba(103,232,249,0.6),0_0_18px_rgba(34,211,238,0.25)]'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span
                className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle"
                style={{ backgroundColor: dot, boxShadow: `0 0 6px ${dot}` }}
              />
              {b.name}
            </button>
          );
        })}
        <div className="h-5 w-px bg-white/10 shrink-0" />
        <button
          onClick={onReset}
          className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <RotateCcw size={13} />
          <span className="hidden sm:inline">Reset View</span>
          <span className="sm:hidden">Reset</span>
        </button>
      </div>
    </div>
  );
}
