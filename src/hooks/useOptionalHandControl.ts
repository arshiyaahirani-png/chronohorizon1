import { useCallback, useEffect, useRef } from 'react';
import { useHandGestureCamera } from './useHandGestureCamera.tsx';

export type OptionalHandControlState = 'off' | 'requesting' | 'active' | 'fallback';

export function useOptionalHandControl() {
  const { enabled, setEnabled: setCameraEnabled, status, gesture, target } = useHandGestureCamera();
  const retryTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    if (!next && retryTimer.current !== null) {
      window.clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    setCameraEnabled(next);
  }, [setCameraEnabled]);

  const state: OptionalHandControlState = !enabled
    ? 'off'
    : status === 'STARTING'
      ? 'requesting'
      : status === 'CAM BLOCKED'
        ? 'fallback'
        : 'active';
  const message = state === 'fallback'
    ? 'Camera unavailable; mouse and touch controls still work.'
    : status === 'NO HAND'
      ? 'Camera active; no hand detected.'
      : undefined;

  const retry = useCallback(() => {
    if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
    setEnabled(false);
    retryTimer.current = window.setTimeout(() => {
      retryTimer.current = null;
      setEnabled(true);
    }, 0);
  }, [setEnabled]);

  return { enabled, setEnabled, state, message, gesture, target, retry };
}
