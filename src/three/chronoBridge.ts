export interface ScreenBody {
  id: string;
  name: string;
  /** Screen-space center, CSS pixels. */
  x: number;
  y: number;
  /** Approximate projected radius, CSS pixels. */
  r: number;
  visible: boolean;
}

export interface ChronoBridge {
  getScreenBodies: () => ScreenBody[];
  /** Rotate the camera around the current target. Deltas are radians. */
  orbit: (dx: number, dy: number) => void;
  /** Dolly in/out; positive d moves closer. */
  zoom: (d: number) => void;
  select: (id: string | null) => void;
  resetView: () => void;
}

let bridge: ChronoBridge | null = null;

export function setChronoBridge(next: ChronoBridge | null) {
  bridge = next;
}

export function getChronoBridge(): ChronoBridge | null {
  return bridge;
}
