import { useEffect, useRef, useState } from 'react';
import { Hand, X } from 'lucide-react';
import { getChronoBridge } from '../three/chronoBridge';

const DWELL_MS = 800;
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe';

type Gesture = 'IDLE' | 'FIST' | 'PINCH' | 'PEACE' | 'PALM';

interface Landmark {
  x: number;
  y: number;
  z: number;
}

function classifyGesture(lm: Landmark[]): Gesture {
  const wrist = lm[0];
  const extended = [8, 12, 16, 20].map((tip, i) => {
    const pip = [6, 10, 14, 18][i];
    return (
      Math.hypot(lm[tip].x - wrist.x, lm[tip].y - wrist.y) >
      Math.hypot(lm[pip].x - wrist.x, lm[pip].y - wrist.y) * 1.15
    );
  });
  const count = extended.filter(Boolean).length;
  const pinchDist = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y);
  if (pinchDist < 0.055) return 'PINCH';
  if (count <= 1) return 'FIST';
  if (extended[0] && extended[1] && count === 2) return 'PEACE';
  if (count >= 4) return 'PALM';
  return 'IDLE';
}

export default function HandControl({ enabled, onClose }: { enabled: boolean; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState('INIT');
  const [target, setTarget] = useState('NONE');
  const [gesture, setGesture] = useState<Gesture>('IDLE');
  const [gestureNote, setGestureNote] = useState('Open palm = orbit · Fist = zoom · Pinch = select · Peace = reset');

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;

    let cursor = { x: 0.5, y: 0.5, active: false };
    let prevHand: { x: number; y: number } | null = null;
    let hoveredId: string | null = null;
    let dwellStart = 0;
    let lastGestureTime = 0;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', resize);
    resize();

    const drawReticle = (hovered: { x: number; y: number; r: number } | null, progress: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!cursor.active) return;
      const x = cursor.x * canvas.width;
      const y = cursor.y * canvas.height;
      ctx.strokeStyle = hovered ? '#fbbf24' : '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(56,189,248,0.9)';
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      if (hovered && progress > 0) {
        const ringR = Math.max(28, hovered.r + 12);
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(hovered.x, hovered.y, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
        ctx.stroke();
      }
    };

    const findHovered = () => {
      const bridge = getChronoBridge();
      if (!bridge) return null;
      const px = cursor.x * window.innerWidth;
      const py = cursor.y * window.innerHeight;
      let best: { id: string; name: string; x: number; y: number; r: number } | null = null;
      let bestD = Infinity;
      for (const b of bridge.getScreenBodies()) {
        if (!b.visible) continue;
        const d = Math.hypot(b.x - px, b.y - py);
        if (d < Math.max(70, b.r) && d < bestD) {
          bestD = d;
          best = b;
        }
      }
      return best;
    };

    const start = async () => {
      try {
        const [{ Hands }, { Camera }] = await Promise.all([
          import(/* @vite-ignore */ `${CDN}/hands/hands.js`),
          import(/* @vite-ignore */ `${CDN}/camera_utils/camera_utils.js`),
        ]);
        if (cancelled) return;
        const hands = new Hands({ locateFile: (f: string) => `${CDN}/hands/${f}` });
        hands.setOptions({
          maxNumHands: 1,
          modelComplexity: 1,
          minDetectionConfidence: 0.65,
          minTrackingConfidence: 0.65,
        });

        hands.onResults((res: { multiHandLandmarks?: Landmark[][] }) => {
          if (cancelled) return;
          const bridge = getChronoBridge();
          const lm = res.multiHandLandmarks?.[0];
          if (!lm) {
            cursor.active = false;
            prevHand = null;
            hoveredId = null;
            setState('NO HAND');
            setTarget('NONE');
            drawReticle(null, 0);
            return;
          }

          cursor.active = true;
          // mirrored: video is flipped horizontally for a natural feel
          cursor.x = 1 - lm[9].x;
          cursor.y = lm[9].y;
          const g = classifyGesture(lm);
          setGesture(g);
          setState('TRACKING');

          const now = performance.now();
          if (!bridge) return;

          if (prevHand && g === 'PALM') bridge.orbit((cursor.x - prevHand.x) * 4, (cursor.y - prevHand.y) * 3);
          if (prevHand && g === 'FIST') bridge.zoom((cursor.y - prevHand.y) * 40);
          if (g === 'PINCH' && now - lastGestureTime > 650) {
            const hit = findHovered();
            if (hit) {
              bridge.select(hit.id);
              setGestureNote(`Pinch → ${hit.name}`);
              lastGestureTime = now;
            }
          }
          if (g === 'PEACE' && now - lastGestureTime > 1200) {
            bridge.resetView();
            setGestureNote('Peace → overview');
            lastGestureTime = now;
          }

          const hovered = findHovered();
          let progress = 0;
          if (hovered) {
            setTarget(hovered.name);
            if (hovered.id !== hoveredId) {
              hoveredId = hovered.id;
              dwellStart = now;
            }
            progress = Math.min(1, (now - dwellStart) / DWELL_MS);
            if (progress >= 1) {
              bridge.select(hovered.id);
              setGestureNote(`Dwell → ${hovered.name}`);
              dwellStart = now + 1500;
            }
          } else {
            hoveredId = null;
            setTarget('NONE');
          }
          drawReticle(hovered, progress);
        });

        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 } });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.srcObject = stream;

        const cam = new Camera(video, {
          onFrame: async () => {
            await hands.send({ image: video });
          },
          width: 320,
          height: 240,
        });
        cam.start();
        setState('STARTING');
      } catch {
        setState('CAM BLOCKED');
      }
    };

    start();

    return () => {
      cancelled = true;
      window.removeEventListener('resize', resize);
      const stream = video.srcObject as MediaStream | null;
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [enabled]);

  if (!enabled) return null;

  const stateColor =
    state === 'TRACKING'
      ? 'text-emerald-400'
      : state === 'CAM BLOCKED'
        ? 'text-rose-400'
        : 'text-cyan-400';

  return (
    <div className="pointer-events-none absolute inset-0 z-40">
      <video ref={videoRef} autoPlay playsInline muted className="hidden" />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      <div className="pointer-events-auto absolute left-3 bottom-36 z-40 w-[250px] max-w-[calc(100vw-24px)] rounded-xl border border-cyan-400/25 bg-black/70 backdrop-blur-xl shadow-[0_0_30px_rgba(34,211,238,0.15)] sm:left-6">
        <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.25em] text-cyan-300">
            <Hand size={12} />
            Hand Control
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-500 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Disable hand control"
          >
            <X size={13} />
          </button>
        </div>
        <div className="space-y-1 px-3 py-2 font-mono text-[10px] leading-relaxed">
          <div className="flex justify-between">
            <span className="text-slate-500">STATE</span>
            <span className={stateColor}>{state}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">TARGET</span>
            <span className="text-amber-400">{target}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">GESTURE</span>
            <span className="text-emerald-400">{gesture}</span>
          </div>
          <div className="pt-1 text-[9px] text-slate-500">{gestureNote}</div>
        </div>
      </div>
    </div>
  );
}
