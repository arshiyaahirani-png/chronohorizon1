import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { getChronoBridge } from '../three/chronoBridge';

type Gesture = 'NONE' | 'POINT' | 'PINCH' | 'PALM' | 'FIST' | 'PEACE';
type CameraStatus = 'OFF' | 'STARTING' | 'TRACKING' | 'NO HAND' | 'CAM BLOCKED';

interface CursorState {
  x: number;
  y: number;
  active: boolean;
  gesture: Gesture;
}

interface HandGestureContextValue {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  status: CameraStatus;
  gesture: Gesture;
  target: string;
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  cursorRef: MutableRefObject<CursorState>;
}

const HandGestureContext = createContext<HandGestureContextValue | null>(null);

function isExtended(landmarks: Array<{ x: number; y: number }>, tip: number, pip: number): boolean {
  return Math.hypot(landmarks[tip].x - landmarks[0].x, landmarks[tip].y - landmarks[0].y) >
    Math.hypot(landmarks[pip].x - landmarks[0].x, landmarks[pip].y - landmarks[0].y) * 1.12;
}

function classifyGesture(landmarks: Array<{ x: number; y: number }>): Gesture {
  const pinch = Math.hypot(landmarks[4].x - landmarks[8].x, landmarks[4].y - landmarks[8].y);
  if (pinch < 0.055) return 'PINCH';

  const fingers = [
    isExtended(landmarks, 8, 6),
    isExtended(landmarks, 12, 10),
    isExtended(landmarks, 16, 14),
    isExtended(landmarks, 20, 18),
  ];
  const extendedCount = fingers.filter(Boolean).length;
  if (fingers[0] && extendedCount === 1) return 'POINT';
  if (fingers[0] && fingers[1] && extendedCount === 2) return 'PEACE';
  if (extendedCount === 4) return 'PALM';
  if (extendedCount === 0) return 'FIST';
  return 'NONE';
}

function isOverHud(x: number, y: number): boolean {
  const element = document.elementFromPoint(x, y);
  return !!element?.closest(
    '.pointer-events-auto, button, input, select, [role="button"], [data-hud-interactive="true"]',
  );
}

export function HandGestureProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState(false);
  const [status, setStatus] = useState<CameraStatus>('OFF');
  const [gesture, setGesture] = useState<Gesture>('NONE');
  const [target, setTarget] = useState('NONE');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const reticleRef = useRef<HTMLCanvasElement | null>(null);
  const cursorRef = useRef<CursorState>({ x: 0.5, y: 0.5, active: false, gesture: 'NONE' });

  const setEnabled = useCallback((next: boolean) => {
    if (next) setStatus('STARTING');
    else {
      setStatus('OFF');
      setGesture('NONE');
      setTarget('NONE');
      cursorRef.current.active = false;
      cursorRef.current.gesture = 'NONE';
    }
    setEnabledState(next);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let animationFrame = 0;
    let landmarker: HandLandmarker | null = null;
    let stream: MediaStream | null = null;
    let lastVideoTime = -1;
    let previousPalm: { x: number; y: number } | null = null;
    let wasPinching = false;
    let wasPeace = false;
    let lastPointTarget: string | null = null;
    let dwellTarget: string | null = null;
    let dwellStartedAt = 0;
    let dwellTriggered = false;
    const targetCooldowns = new Map<string, number>();
    const reticle = reticleRef.current;
    const reticleContext = reticle?.getContext('2d') ?? null;
    const resizeReticle = () => {
      if (!reticle) return;
      reticle.width = window.innerWidth;
      reticle.height = window.innerHeight;
    };
    resizeReticle();
    window.addEventListener('resize', resizeReticle);

    setStatus('STARTING');
    setGesture('NONE');
    setTarget('NONE');

    const stopTracks = () => {
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    const onPageUnload = () => {
      cancelled = true;
      cancelAnimationFrame(animationFrame);
      stopTracks();
      landmarker?.close();
    };
    window.addEventListener('beforeunload', onPageUnload);

    const selectPointTarget = (now: number, x: number, y: number): string | null => {
      if (isOverHud(x, y)) {
        lastPointTarget = null;
        setTarget('NONE');
        return null;
      }

      const bridge = getChronoBridge();
      if (!bridge) return null;
      const hit = bridge.getScreenBodies()
        .filter((body) => body.visible)
        .map((body) => ({ body, distance: Math.hypot(body.x - x, body.y - y) }))
        .filter(({ body, distance }) => distance <= Math.max(32, body.r))
        .sort((a, b) => a.distance - b.distance)[0];

      if (!hit) {
        lastPointTarget = null;
        setTarget('NONE');
        return null;
      }

      setTarget(hit.body.name);
      const targetKey = `${hit.body.id}:${hit.body.name}`;
      if (lastPointTarget === targetKey) return targetKey;
      if (now - (targetCooldowns.get(targetKey) ?? -Infinity) < 500) return targetKey;
      targetCooldowns.set(targetKey, now);
      lastPointTarget = targetKey;
      bridge.select(hit.body.id);
      return targetKey;
    };

    const dwellSelectTarget = (now: number, x: number, y: number) => {
      if (isOverHud(x, y)) {
        dwellTarget = null;
        dwellTriggered = false;
        setTarget('NONE');
        return;
      }

      const bridge = getChronoBridge();
      const hit = bridge?.getScreenBodies()
        .filter((body) => body.visible)
        .map((body) => ({ body, distance: Math.hypot(body.x - x, body.y - y) }))
        .filter(({ body, distance }) => distance <= Math.max(32, body.r))
        .sort((a, b) => a.distance - b.distance)[0];
      if (!bridge || !hit) {
        dwellTarget = null;
        dwellTriggered = false;
        setTarget('NONE');
        return;
      }

      const targetKey = `${hit.body.id}:${hit.body.name}`;
      setTarget(hit.body.name);
      if (dwellTarget !== targetKey) {
        dwellTarget = targetKey;
        dwellStartedAt = now;
        dwellTriggered = false;
      }
      if (dwellTriggered || now - dwellStartedAt < 700) return;
      dwellTriggered = true;
      if (now - (targetCooldowns.get(targetKey) ?? -Infinity) < 500) return;
      targetCooldowns.set(targetKey, now);
      bridge.select(hit.body.id);
    };

    const processFrame = () => {
      if (cancelled) return;
      animationFrame = requestAnimationFrame(processFrame);
      const video = videoRef.current;
      if (!landmarker || !video || video.readyState < 2 || video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;

      const result = landmarker.detectForVideo(video, performance.now());
      const landmarks = result.landmarks?.[0];
      if (!landmarks) {
        cursorRef.current.active = false;
        cursorRef.current.gesture = 'NONE';
        previousPalm = null;
        lastPointTarget = null;
        dwellTarget = null;
        dwellTriggered = false;
        setStatus('NO HAND');
        setGesture('NONE');
        setTarget('NONE');
        if (reticle && reticleContext) reticleContext.clearRect(0, 0, reticle.width, reticle.height);
        return;
      }

      const rawX = 1 - landmarks[8].x;
      const rawY = landmarks[8].y;
      const cursor = cursorRef.current;
      const smoothing = 0.38;
      cursor.x = cursor.active ? cursor.x + (rawX - cursor.x) * smoothing : rawX;
      cursor.y = cursor.active ? cursor.y + (rawY - cursor.y) * smoothing : rawY;
      cursor.active = true;
      const nextGesture = classifyGesture(landmarks);
      cursor.gesture = nextGesture;
      setStatus('TRACKING');
      setGesture((current) => current === nextGesture ? current : nextGesture);

      const now = performance.now();
      const screenX = cursor.x * window.innerWidth;
      const screenY = cursor.y * window.innerHeight;
      const blocked = isOverHud(screenX, screenY);
      const bridge = getChronoBridge();
      if (reticle && reticleContext) {
        reticleContext.clearRect(0, 0, reticle.width, reticle.height);
        reticleContext.beginPath();
        reticleContext.arc(screenX, screenY, 15, 0, Math.PI * 2);
        reticleContext.strokeStyle = blocked ? 'rgba(148,163,184,0.65)' : nextGesture === 'POINT' ? '#fbbf24' : '#2dd4bf';
        reticleContext.lineWidth = 2;
        reticleContext.stroke();
        reticleContext.beginPath();
        reticleContext.arc(screenX, screenY, 2.5, 0, Math.PI * 2);
        reticleContext.fillStyle = '#e0f2fe';
        reticleContext.fill();
      }

      if (nextGesture === 'POINT') {
        if (blocked) {
          lastPointTarget = null;
          dwellTarget = null;
          dwellTriggered = false;
          setTarget('NONE');
        } else {
          const pointTarget = selectPointTarget(now, screenX, screenY);
          if (pointTarget) {
            dwellTarget = pointTarget;
            dwellStartedAt = now;
            dwellTriggered = true;
          } else {
            dwellTarget = null;
            dwellTriggered = false;
          }
        }
      } else {
        lastPointTarget = null;
        if (nextGesture === 'NONE' && !blocked) dwellSelectTarget(now, screenX, screenY);
        else {
          dwellTarget = null;
          dwellTriggered = false;
          if (blocked) setTarget('NONE');
        }
      }

      const palm = { x: 1 - landmarks[9].x, y: landmarks[9].y };
      if (bridge && !blocked) {
        if (nextGesture === 'PALM' && previousPalm) {
          bridge.orbit((palm.x - previousPalm.x) * 4.2, (palm.y - previousPalm.y) * 3);
        }
        if (nextGesture === 'FIST' && previousPalm) {
          bridge.zoom((palm.y - previousPalm.y) * 25);
        }
        if (nextGesture === 'PINCH' && !wasPinching) {
          const hit = bridge.getScreenBodies()
            .filter((body) => body.visible)
            .map((body) => ({ body, distance: Math.hypot(body.x - screenX, body.y - screenY) }))
            .filter(({ body, distance }) => distance <= Math.max(32, body.r))
            .sort((a, b) => a.distance - b.distance)[0];
          if (hit) bridge.select(hit.body.id);
          else bridge.zoom(-0.2);
        }
        if (nextGesture === 'PEACE' && !wasPeace) bridge.resetView();
      }
      wasPinching = nextGesture === 'PINCH';
      wasPeace = nextGesture === 'PEACE';
      previousPalm = palm;
    };

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is unavailable in this browser.');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: 'user' },
          audio: false,
        });
        if (cancelled) {
          stopTracks();
          return;
        }
        const video = videoRef.current;
        if (!video) throw new Error('Camera preview is not mounted.');
        video.srcObject = stream;
        await video.play();

        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm',
        );
        landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
        });
        if (cancelled) {
          landmarker.close();
          stopTracks();
          return;
        }
        processFrame();
      } catch {
        if (!cancelled) {
          stopTracks();
          setStatus('CAM BLOCKED');
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
      cancelAnimationFrame(animationFrame);
      window.removeEventListener('beforeunload', onPageUnload);
      window.removeEventListener('resize', resizeReticle);
      stopTracks();
      landmarker?.close();
      cursorRef.current.active = false;
      if (reticle && reticleContext) reticleContext.clearRect(0, 0, reticle.width, reticle.height);
    };
  }, [enabled]);

  const value = useMemo<HandGestureContextValue>(() => ({
    enabled,
    setEnabled,
    status,
    gesture,
    target,
    videoRef,
    cursorRef,
  }), [enabled, setEnabled, status, gesture, target]);

  return (
    <HandGestureContext.Provider value={value}>
      <canvas
        ref={reticleRef}
        className={`pointer-events-none fixed inset-0 z-30 h-full w-full ${enabled ? 'block' : 'hidden'}`}
      />
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`pointer-events-none fixed bottom-[190px] right-3 z-40 h-[86px] w-[170px] rounded-lg border border-cyan-400/25 object-cover shadow-lg [transform:scaleX(-1)] sm:right-4 ${enabled ? 'block' : 'hidden'}`}
      />
      {children}
    </HandGestureContext.Provider>
  );
}

export function useHandGestureCamera(): HandGestureContextValue {
  const context = useContext(HandGestureContext);
  if (!context) throw new Error('useHandGestureCamera must be used within HandGestureProvider.');
  return context;
}
