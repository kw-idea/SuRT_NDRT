import { describe, expect, it } from 'vitest';
import { computeGeometry, fitsScreen, maxEyeDistanceMm, mmToVisualAngle, visualAngleToMm } from '../src/geometry';

// Galaxy Tab S7: 2560×1600 px @ 274 ppi
const TAB_S7_W = (2560 / 274) * 25.4;
const TAB_S7_H = (1600 / 274) * 25.4;

describe('visualAngleToMm', () => {
  it('ISO가 제시한 800 mm 환산값과 일치 (타겟 0.7° ≈ 10 mm, 선 0.07° ≈ 1 mm)', () => {
    expect(visualAngleToMm(0.7, 800)).toBeCloseTo(9.77, 2);
    expect(visualAngleToMm(0.07, 800)).toBeCloseTo(0.98, 2);
  });

  it.each([
    [500, 113.9, 6.11, 5.59, 0.61],
    [600, 136.7, 7.33, 6.7, 0.73],
    [700, 159.5, 8.55, 7.82, 0.86],
    [800, 182.3, 9.77, 8.94, 0.98],
  ])('d=%i mm 크기표', (d, area, target, distractor, stroke) => {
    const g = computeGeometry({ eyeDistanceMm: d, aspect: '4:3', preset: 'iso-table1' });
    expect(g.areaWidthMm).toBeCloseTo(area, 1);
    expect(g.targetDiameterMm).toBeCloseTo(target, 2);
    expect(g.distractorDiameterMm).toBeCloseTo(distractor, 2);
    expect(g.strokeMm).toBeCloseTo(stroke, 2);
    expect(g.areaHeightMm).toBeCloseTo(g.areaWidthMm * 0.75, 6);
    expect(g.nStrips).toBe(8);
    expect(g.nDistractors).toBe(50);
  });

  it('역변환', () => {
    expect(mmToVisualAngle(visualAngleToMm(13, 650), 650)).toBeCloseTo(13, 9);
  });

  it('§5.4.3 예시 프리셋: 78.5 cm에서 타겟 14 mm, 방해원 12 mm', () => {
    const g = computeGeometry({ eyeDistanceMm: 785, aspect: '4:3', preset: 'iso-example' });
    expect(g.targetDiameterMm).toBeCloseTo(13.9, 1);
    expect(g.distractorDiameterMm).toBeCloseTo(12.1, 1);
  });

  it('잘못된 거리는 거부', () => {
    expect(() => computeGeometry({ eyeDistanceMm: 0, aspect: '4:3', preset: 'iso-table1' })).toThrow();
    expect(() => computeGeometry({ eyeDistanceMm: NaN, aspect: '4:3', preset: 'iso-table1' })).toThrow();
  });
});

describe('Tab S7 화면 수용', () => {
  it('4:3 최대 눈 거리 ≈ 860 mm (높이 한계)', () => {
    const max = maxEyeDistanceMm('4:3', TAB_S7_W, TAB_S7_H);
    expect(max).toBeGreaterThan(860);
    expect(max).toBeLessThan(870);
    const at = (d: number) => computeGeometry({ eyeDistanceMm: d, aspect: '4:3', preset: 'iso-table1' });
    expect(fitsScreen(at(Math.floor(max)), TAB_S7_W, TAB_S7_H)).toBe(true);
    expect(fitsScreen(at(Math.ceil(max) + 1), TAB_S7_W, TAB_S7_H)).toBe(false);
  });

  it('16:9 최대 눈 거리 ≈ 1040 mm (폭 한계)', () => {
    const max = maxEyeDistanceMm('16:9', TAB_S7_W, TAB_S7_H);
    expect(max).toBeGreaterThan(1035);
    expect(max).toBeLessThan(1045);
  });
});
