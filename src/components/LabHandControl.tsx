import { useEffect, useRef, useState } from 'react';
import { Hand, X } from 'lucide-react';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { LabBridge } from '../three/labScene';

type Gesture = 'PALM' | 'POINT' | 'PINCH' | 'NONE';

interface LabHandControlProps {
  enabled: boolean;
  bridge: LabBridge;
}

export default function LabHandControl({ enabled, bridge }: LabHandControlProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState('INIT');
  const [gesture, setGesture] = useState<Gesture>('NONE');

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const reticleEl = document.getElementById('lab-reticle');

    let landmarker: HandLandmarker | null = null;
    let lastPalm: { x: number; y: number } | null = null;
    let pinchCooldown = 0;
    let raf = 0;
    let lastVideoTime = -1;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', resize);
    resize();

    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: 'user' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();

        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm',
        );
        landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
        });
        if (cancelled) return;
        setState('TRACKING');
        loop();
      } catch {
        setState('CAM BLOCKED');
      }
    };

    const loop = () => {
      if (cancelled) return;
      raf = requestAnimationFrame(loop);
      if (!landmarker || video.readyState < 2) return;
      if (video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;

      const res = landmarker.detectForVideo(video, performance.now());
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const lm = res.landmarks?.[0];
      if (!lm) {
        lastPalm = null;
        setGesture('NONE');
        if (reticleEl) reticleEl.style.display = 'none';
        return;
      }

      // mirror overlay
      ctx.fillStyle = '#2dd4bf';
      for (const p of lm) {
        ctx.beginPath();
        ctx.arc((1 - p.x) * canvas.width, p.y * canvas.height, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      const wrist = lm[0];
      const midMcp = lm[9];
      const thumbTip = lm[4];
      const indexTip = lm[8];
      const indexPip = lm[6];
      const handScale = Math.hypot(midMcp.x - wrist.x, midMcp.y - wrist.y) || 0.1;
      const pinchDist = Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y) / handScale;
      const indexExtended = indexTip.y < indexPip.y - 0.03;
      const palmX = 1 - midMcp.x;
      const palmY = midMcp.y;
      const screenX = (1 - indexTip.x) * window.innerWidth;
      const screenY = indexTip.y * window.innerHeight;

      if (pinchDist < 0.36 && pinchCooldown <= 0) {
        setGesture('PINCH');
        const px = screenX / window.innerWidth;
        const py = screenY / window.innerHeight;
        const hit = bridge
          .getScreenBodies()
          .filter((b) => b.visible)
          .map((b) => ({ b, d: Math.hypot(b.x - px * window.innerWidth, b.y - py * window.innerHeight) }))
          .filter(({ b, d }) => d < Math.max(70, b.r))
          .sort((a, c) => a.d - c.d)[0];
        if (hit) {
          bridge.select(hit.b.id);
          pinchCooldown = 28;
        } else {
          bridge.zoom(-0.25);
        }
      } else if (indexExtended) {
        setGesture('POINT');
        if (reticleEl) {
          reticleEl.style.display = 'block';
          reticleEl.style.left = `${screenX}px`;
          reticleEl.style.top = `${screenY}px`;
        }
      } else {
        setGesture('PALM');
        if (reticleEl) reticleEl.style.display = 'none';
        if (lastPalm) {
          bridge.orbit((palmX - lastPalm.x) * 4.2, (palmY - lastPalm.y) * 3.0);
        }
      }
      if (pinchCooldown > 0) pinchCooldown--;
      lastPalm = { x: palmX, y: palmY };
    };

    start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      if (reticleEl) reticleEl.style.display = 'none';
      const stream = video.srcObject as MediaStream | null;
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      landmarker?.close();
    };
  }, [enabled, bridge]);

  if (!enabled) return null;

  const stateColor =
    state === 'TRACKING' ? 'text-emerald-400' : state === 'CAM BLOCKED' ? 'text-rose-400' : 'text-cyan-400';

  return (
    <div className="pointer-events-none absolute inset-0 z-40">
      <video ref={videoRef} autoPlay playsInline muted className="hidden" />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <div
        id="lab-reticle"
        className="absolute h-[26px] w-[26px] rounded-full border-2 border-teal-400 shadow-[0_0_14px_rgba(45,212,191,0.7)]"
        style={{ display: 'none', transform: 'translate(-50%,-50%)' }}
      />
      <div className="pointer-events-auto absolute bottom-36 right-4 z-40 w-[200px] rounded-xl border border-cyan-400/25 bg-black/70 backdrop-blur-xl sm:right-6">
        <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.25em] text-cyan-300">
            <Hand size={12} />
            Hand Cam
          </div>
        </div>
        <div className="space-y-1 px-3 py-2 font-mono text-[10px]">
          <div className="flex justify-between">
            <span className="text-slate-500">STATE</span>
            <span className={stateColor}>{state}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">GESTURE</span>
            <span className="text-emerald-400">{gesture}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
