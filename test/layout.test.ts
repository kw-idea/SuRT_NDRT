import { describe, expect, it } from 'vitest';
import { type Aspect, type PresetId, computeGeometry } from '../src/geometry';
import { createStripScheduler, generateScreen, stripAt, stripWidthMm } from '../src/layout';
import { createRng } from '../src/random';

const cases: [number, Aspect, PresetId][] = [];
for (const d of [400, 500, 600, 700, 800, 860]) {
  for (const aspect of ['4:3', '16:9'] as Aspect[]) {
    for (const preset of ['iso-table1', 'iso-example'] as PresetId[]) cases.push([d, aspect, preset]);
  }
}

describe('generateScreen', () => {
  it.each(cases)('d=%i %s %s: 51개, 영역 안, 비중첩, 타겟은 지정 영역 안에 완전히 포함', (d, aspect, preset) => {
    const g = computeGeometry({ eyeDistanceMm: d, aspect, preset });
    const rng = createRng(d * 31 + aspect.length);
    const sw = stripWidthMm(g);
    for (let i = 0; i < 40; i++) {
      const strip = i % g.nStrips;
      const s = generateScreen(g, rng, strip);
      const all = [s.target, ...s.distractors];
      expect(s.distractors).toHaveLength(50);
      expect(s.targetStrip).toBe(strip);
      expect(s.target.r).toBeCloseTo(g.targetDiameterMm / 2, 9);
      for (const c of s.distractors) expect(c.r).toBeCloseTo(g.distractorDiameterMm / 2, 9);

      // 타겟이 한 영역 안에 완전히 포함
      expect(s.target.x - s.target.r).toBeGreaterThanOrEqual(strip * sw);
      expect(s.target.x + s.target.r).toBeLessThanOrEqual((strip + 1) * sw);

      for (const c of all) {
        expect(c.x - c.r).toBeGreaterThanOrEqual(0);
        expect(c.y - c.r).toBeGreaterThanOrEqual(0);
        expect(c.x + c.r).toBeLessThanOrEqual(g.areaWidthMm);
        expect(c.y + c.r).toBeLessThanOrEqual(g.areaHeightMm);
      }
      for (let a = 0; a < all.length; a++) {
        for (let b = a + 1; b < all.length; b++) {
          const dist = Math.hypot(all[a].x - all[b].x, all[a].y - all[b].y);
          expect(dist).toBeGreaterThanOrEqual(all[a].r + all[b].r + g.strokeMm);
        }
      }
    }
  });

  it('같은 시드 → 같은 화면', () => {
    const g = computeGeometry({ eyeDistanceMm: 700, aspect: '4:3', preset: 'iso-table1' });
    const a = generateScreen(g, createRng(42), 3);
    const b = generateScreen(g, createRng(42), 3);
    const c = generateScreen(g, createRng(43), 3);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('잘못된 영역 번호는 거부', () => {
    const g = computeGeometry({ eyeDistanceMm: 700, aspect: '4:3', preset: 'iso-table1' });
    expect(() => generateScreen(g, createRng(1), 8)).toThrow();
    expect(() => generateScreen(g, createRng(1), -1)).toThrow();
  });
});

describe('stripAt', () => {
  const g = computeGeometry({ eyeDistanceMm: 700, aspect: '4:3', preset: 'iso-table1' });
  const sw = stripWidthMm(g);

  it('영역 경계', () => {
    expect(stripAt(g, 0, 10)).toBe(0);
    expect(stripAt(g, sw - 1e-9, 10)).toBe(0);
    expect(stripAt(g, sw, 10)).toBe(1);
    expect(stripAt(g, g.areaWidthMm - 1e-9, 10)).toBe(7);
  });

  it('표시 영역 밖은 -1', () => {
    expect(stripAt(g, -0.1, 10)).toBe(-1);
    expect(stripAt(g, g.areaWidthMm, 10)).toBe(-1);
    expect(stripAt(g, 10, -0.1)).toBe(-1);
    expect(stripAt(g, 10, g.areaHeightMm)).toBe(-1);
  });
});

describe('createStripScheduler', () => {
  it('8회마다 모든 영역이 정확히 한 번씩', () => {
    const next = createStripScheduler(createRng(7), 8);
    for (let round = 0; round < 20; round++) {
      const seen = Array.from({ length: 8 }, () => next()).sort();
      expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    }
  });
});
