export const G = 6.6743e-11;
export const C = 299792458;
export const SOLAR_MASS_KG = 1.9885e30;
export const SOLAR_RADIUS_M = 6.9634e8;

export type SchwarzschildRegime = 'exterior' | 'horizon' | 'interior' | 'invalid';

export interface GravitationalTimeDilation {
  factor: number;
  regime: SchwarzschildRegime;
  schwarzschildRadiusM: number;
  ratioToHorizon: number;
  warning?: string;
}

export function schwarzschildRadiusM(massKg: number): number {
  if (!Number.isFinite(massKg) || massKg <= 0) return 0;
  const radius = (2 * G * massKg) / (C * C);
  return Number.isFinite(radius) ? radius : Number.MAX_VALUE;
}

export function gravitationalTimeDilation(
  massKg: number,
  radiusM: number,
): GravitationalTimeDilation {
  const horizonM = schwarzschildRadiusM(massKg);
  if (!Number.isFinite(massKg) || massKg <= 0 || !Number.isFinite(radiusM) || radiusM <= 0) {
    return {
      factor: 0,
      regime: 'invalid',
      schwarzschildRadiusM: horizonM,
      ratioToHorizon: 0,
      warning: 'Mass and radius must be positive finite values.',
    };
  }

  const ratioToHorizon = horizonM > 0 ? radiusM / horizonM : Number.POSITIVE_INFINITY;
  if (radiusM <= horizonM) {
    const regime = radiusM === horizonM ? 'horizon' : 'interior';
    return {
      factor: 0,
      regime,
      schwarzschildRadiusM: horizonM,
      ratioToHorizon,
      warning: regime === 'horizon'
        ? 'At the Schwarzschild horizon, the static-observer clock rate tends to zero.'
        : 'Inside the Schwarzschild horizon, a static observer cannot remain at fixed radius.',
    };
  }

  const factor = Math.sqrt(Math.max(0, 1 - horizonM / radiusM));
  return {
    factor: Number.isFinite(factor) ? factor : 0,
    regime: 'exterior',
    schwarzschildRadiusM: horizonM,
    ratioToHorizon,
    ...(ratioToHorizon <= 1.1
      ? { warning: 'Near the horizon, the static-observer clock rate is strongly reduced.' }
      : {}),
  };
}
