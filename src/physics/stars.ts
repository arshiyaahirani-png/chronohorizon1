import {
  gravitationalTimeDilation,
  SOLAR_MASS_KG,
  SOLAR_RADIUS_M,
  schwarzschildRadiusM,
  type GravitationalTimeDilation,
} from './schwarzschild';

export type StarPresetId = 'sol' | 'wolf-rayet' | 'pulsar' | 'sag-a-star';

export interface StarPreset {
  id: StarPresetId;
  name: string;
  classification: string;
  massKg: number;
  radiusM: number;
  schwarzschildRadiusM: number;
  surfaceDilation: GravitationalTimeDilation;
}

function createPreset(
  id: StarPresetId,
  name: string,
  classification: string,
  massKg: number,
  radiusM: number,
): StarPreset {
  return {
    id,
    name,
    classification,
    massKg,
    radiusM,
    schwarzschildRadiusM: schwarzschildRadiusM(massKg),
    surfaceDilation: gravitationalTimeDilation(massKg, radiusM),
  };
}

const sagittariusAMassKg = 4.15e6 * SOLAR_MASS_KG;

export const STAR_PRESETS: readonly StarPreset[] = [
  createPreset('sol', 'Solar Star', 'G2V', SOLAR_MASS_KG, SOLAR_RADIUS_M),
  createPreset('wolf-rayet', 'Wolf-Rayet Progenitor', 'Wolf-Rayet progenitor model', 20 * SOLAR_MASS_KG, 2 * SOLAR_RADIUS_M),
  createPreset('pulsar', 'Millisecond Pulsar', 'Neutron star model', 1.4 * SOLAR_MASS_KG, 12000),
  createPreset(
    'sag-a-star',
    'Sagittarius A* reference',
    'Supermassive black hole reference',
    sagittariusAMassKg,
    schwarzschildRadiusM(sagittariusAMassKg),
  ),
];

export function getStarPreset(id: StarPresetId): StarPreset {
  const preset = STAR_PRESETS.find((candidate) => candidate.id === id);
  if (!preset) throw new RangeError(`Unknown star preset: ${id}`);
  return preset;
}
