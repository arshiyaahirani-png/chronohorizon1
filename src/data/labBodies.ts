export interface LabBody {
  id: string;
  name: string;
  radius: number;
  /** Orbit radius around Sgr A*; 0 = static (Sgr A* itself). Negative = reverse orbit direction handled in scene. */
  dist: number;
  speed: number;
  color: number;
  emissiveIntensity: number;
  desc: string;
  /** Surface gravity in m/s². */
  gravity: number;
  /** Schwarzschild radius in scene units, used for the dilation + redshift readouts. */
  rsScene: number;
}

/** Scene-unit radius of Sgr A*'s event horizon: 2GM/c² for ~4.15M solar masses. */
const SGR_RS = 2.3;

export const LAB_BODIES: LabBody[] = [
  {
    id: 'sgr',
    name: 'Sagittarius A*',
    radius: 2.3,
    dist: 0,
    speed: 0,
    color: 0xffb36b,
    emissiveIntensity: 0.55,
    desc: 'The supermassive black hole at the heart of the Milky Way — about 4 million solar masses, imaged by the EHT in 2022.',
    gravity: 0,
    rsScene: SGR_RS,
  },
  {
    id: 'm87',
    name: 'M87*',
    radius: 3.1,
    dist: 24,
    speed: 0.08,
    color: 0xff7847,
    emissiveIntensity: 0.4,
    desc: 'The first black hole ever photographed (2019). It anchors a relativistic jet 5,000 light-years long and weighs ~6.5 billion suns.',
    gravity: 0,
    rsScene: 3.1,
  },
  {
    id: 'cyg',
    name: 'Cygnus X-1',
    radius: 1.5,
    dist: -17,
    speed: 0.016,
    color: 0x60a5fa,
    emissiveIntensity: 0.35,
    desc: 'The first black hole widely accepted to exist. A stellar-mass giant stripping gas from a blue supergiant companion, shining bright in X-rays.',
    gravity: 0,
    rsScene: 1.5,
  },
  {
    id: 'sun',
    name: 'Solar Star',
    radius: 2.0,
    dist: 14,
    speed: 0.22,
    color: 0xfacc15,
    emissiveIntensity: 0.45,
    desc: 'A main-sequence star pinned to the scrubber. Drag the collapse timeline to swell it into a red giant, crush it through core collapse, and end at an event horizon.',
    gravity: 0,
    rsScene: 0,
  },
  {
    id: 'earth',
    name: 'Earth + Aero',
    radius: 1.0,
    dist: -10,
    speed: 0.34,
    color: 0x38bdf8,
    emissiveIntensity: 0.18,
    desc: 'Home world with an aerophysics overlay: enable it to compare a hypersonic bow shock around the planet against a Mach shock layer.',
    gravity: 9.80665,
    rsScene: 0,
  },
  {
    id: 'bhs',
    name: 'Black Hole Star',
    radius: 2.4,
    dist: 19,
    speed: 0.012,
    color: 0xf43f5e,
    emissiveIntensity: 0.5,
    desc: 'An early-universe "Little Red Dot": a black-hole-powered envelope that grows by swallowing matter at super-Eddington rates.',
    gravity: 0,
    rsScene: 2.4,
  },
];

export const COLLAPSE_STAGES = ['Main Sequence', 'Red Giant', 'Core Collapse', 'Event Horizon'];
