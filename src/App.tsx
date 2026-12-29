import { useState, useCallback } from 'react';
import Scene from './components/Scene';
import SelectorBar from './components/SelectorBar';
import TelemetryPanel from './components/TelemetryPanel';
import DilationLab from './components/DilationLab';
import HandControl from './components/HandControl';
import BlackHoleLab from './components/BlackHoleLab';
import IntroModal, { INTRO_DISMISSED_KEY } from './components/IntroModal';
import PhysicsInfo from './components/PhysicsInfo';
import { CircleHelp, Magnet, Orbit, Telescope } from 'lucide-react';
import { BODIES } from './data/bodies';
import { HandGestureProvider } from './hooks/useHandGestureCamera.tsx';

export default function App() {
  return (
    <HandGestureProvider>
      <AppContent />
    </HandGestureProvider>
  );
}

function AppContent() {
  const [mode, setMode] = useState<'solar' | 'lab'>('solar');
  const [introOpen, setIntroOpen] = useState(
    () => window.localStorage.getItem(INTRO_DISMISSED_KEY) !== 'true',
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [showWell, setShowWell] = useState(true);
  const [orbitsPlaying, setOrbitsPlaying] = useState(true);
  const [probeDistance, setProbeDistance] = useState(4);
  const [collapseByBody, setCollapseByBody] = useState<Record<string, number>>({});

  const body = BODIES.find((b) => b.id === selected) ?? null;

  const handleSelect = useCallback((id: string | null) => {
    setSelected(id);
  }, []);

  const handleReset = useCallback(() => {
    setSelected(null);
    setResetSignal((s) => s + 1);
  }, []);

  if (mode === 'lab') {
    return (
      <div className="relative h-screen w-screen overflow-hidden bg-[#050814] font-sans text-slate-200">
        <BlackHoleLab onExit={() => setMode('solar')} onOpenIntro={() => setIntroOpen(true)} />
        <HandControl />
        <IntroModal open={introOpen} onClose={() => setIntroOpen(false)} />
      </div>
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#02030a] font-sans text-slate-200">
      <Scene
        selected={selected}
        onSelect={handleSelect}
        resetSignal={resetSignal}
        showWell={showWell}
        orbitsPlaying={orbitsPlaying}
        probeDistance={probeDistance}
        collapseByBody={collapseByBody}
      />

      {/* top title overlay */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between px-4 pt-4 sm:px-6">
        <div>
          <h1 className="text-xl font-bold tracking-[0.3em] text-white/90 sm:text-2xl">
            CHRONO<span className="text-cyan-400">HORIZON</span>
          </h1>
          <p className="mt-0.5 text-[10px] uppercase tracking-[0.35em] text-slate-500">
            AstroGPT &middot; Spacetime Telemetry
          </p>
        </div>
        {body && (
          <div className="hidden md:block text-right">
            <div className="text-[10px] uppercase tracking-[0.3em] text-slate-500">Tracking</div>
            <div className="font-mono text-sm text-cyan-300">{body.name}</div>
          </div>
        )}
      </header>

      {/* left-side toggles */}
      <div className="absolute left-3 top-3 z-20 flex flex-col gap-2 sm:left-6 sm:top-24">
        <button
          onClick={() => setShowWell((v) => !v)}
          className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium tracking-wide backdrop-blur-xl transition-all duration-200 ${
            showWell
              ? 'border-white/15 bg-white/10 text-cyan-100'
              : 'border-white/10 bg-black/50 text-slate-400 hover:text-white'
          }`}
          aria-pressed={showWell}
        >
          <Magnet size={13} />
          Gravity Well
        </button>
        <button
          onClick={() => setOrbitsPlaying((v) => !v)}
          className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium tracking-wide backdrop-blur-xl transition-all duration-200 ${
            orbitsPlaying
              ? 'border-white/15 bg-white/10 text-emerald-100'
              : 'border-white/10 bg-black/50 text-slate-400 hover:text-white'
          }`}
          aria-pressed={orbitsPlaying}
        >
          <Orbit size={13} />
          Orbit Motion: {orbitsPlaying ? 'On' : 'Off'}
        </button>
        <button
          onClick={() => setMode('lab')}
          className="flex items-center gap-2 rounded-full border border-white/10 bg-black/50 px-3 py-1.5 text-[11px] font-medium tracking-wide text-orange-100 backdrop-blur-xl transition-all duration-200 hover:bg-white/10"
        >
          <Telescope size={13} />
          Black Hole Lab
        </button>
        <button
          onClick={() => setIntroOpen(true)}
          className="flex items-center gap-2 rounded-full border border-white/10 bg-black/50 px-3 py-1.5 text-[11px] font-medium tracking-wide text-slate-200 backdrop-blur-xl transition-colors hover:bg-white/10"
        >
          <CircleHelp size={13} />
          Quick Guide
        </button>
        <PhysicsInfo />
      </div>

      {body && (
        <TelemetryPanel
          body={body}
          collapseProgress={collapseByBody[body.id] ?? 0}
          onCollapseChange={(progress) =>
            setCollapseByBody((current) => ({ ...current, [body.id]: progress }))
          }
          onClose={() => handleReset()}
        />
      )}
      {body && <DilationLab body={body} probeDistance={probeDistance} onProbeDistanceChange={setProbeDistance} />}

      <SelectorBar selected={selected} onSelect={handleSelect} onReset={handleReset} />

      <HandControl />
      <IntroModal open={introOpen} onClose={() => setIntroOpen(false)} />
    </div>
  );
}
