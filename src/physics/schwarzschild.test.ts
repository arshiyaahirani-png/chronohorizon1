import { describe, expect, it } from 'bun:test';
import {
  C,
  G,
  gravitationalTimeDilation,
  SOLAR_MASS_KG,
  schwarzschildRadiusM,
} from './schwarzschild';
import { STAR_PRESETS } from './stars';

describe('Schwarzschild physics', () => {
  it('computes r_s = 2GM/c² for one solar mass', () => {
    const expected = (2 * G * SOLAR_MASS_KG) / (C * C);
    expect(schwarzschildRadiusM(SOLAR_MASS_KG)).toBeCloseTo(expected, 10);
    expect(schwarzschildRadiusM(SOLAR_MASS_KG)).toBeCloseTo(2953.34, 1);
    expect(Number.isNaN(schwarzschildRadiusM(Number.NaN))).toBe(false);
  });

  it('keeps the reference star preset catalog to four Schwarzschild-backed entries', () => {
    expect(STAR_PRESETS.map((preset) => preset.id)).toEqual([
      'sol',
      'wolf-rayet',
      'pulsar',
      'sag-a-star',
    ]);
    expect(STAR_PRESETS.every((preset) =>
      Number.isFinite(preset.schwarzschildRadiusM) &&
      preset.surfaceDilation.regime !== 'invalid',
    )).toBe(true);
  });

  it('clamps horizon and interior clock factors and supplies warnings', () => {
    const horizonM = schwarzschildRadiusM(SOLAR_MASS_KG);
    const atHorizon = gravitationalTimeDilation(SOLAR_MASS_KG, horizonM);
    const interior = gravitationalTimeDilation(SOLAR_MASS_KG, horizonM / 2);

    expect(atHorizon.regime).toBe('horizon');
    expect(atHorizon.factor).toBe(0);
    expect(atHorizon.warning).toBeTruthy();
    expect(interior.regime).toBe('interior');
    expect(interior.factor).toBe(0);
    expect(interior.warning).toBeTruthy();
    expect(Number.isNaN(atHorizon.factor)).toBe(false);
    expect(Number.isNaN(interior.ratioToHorizon)).toBe(false);

    const invalid = gravitationalTimeDilation(Number.NaN, Number.NaN);
    expect(invalid.regime).toBe('invalid');
    expect(Number.isNaN(invalid.factor)).toBe(false);
    expect(Number.isNaN(invalid.schwarzschildRadiusM)).toBe(false);
  });

  it('approaches the far-observer clock rate in the weak field', () => {
    const result = gravitationalTimeDilation(SOLAR_MASS_KG, 1e15);
    expect(result.regime).toBe('exterior');
    expect(result.factor).toBeGreaterThan(0.999999);
    expect(result.factor).toBeLessThanOrEqual(1);
  });
});
