import type { Geometry } from './geometry';
import { type Rng, shuffle, uniform } from './random';

export interface Circle {
  x: number;
  y: number;
  /** 바깥 반지름 (mm) */
  r: number;
}

export interface Screen {
  target: Circle;
  targetStrip: number;
  distractors: Circle[];
}

const MAX_TRIES_PER_CIRCLE = 2000;
const MAX_SCREEN_RESTARTS = 50;

export function stripWidthMm(g: Geometry): number {
  return g.areaWidthMm / g.nStrips;
}

/** 표시 영역 안의 x(mm)가 속한 영역 번호(0부터, 왼쪽→오른쪽). 영역 밖이면 -1 */
export function stripAt(g: Geometry, xMm: number, yMm: number): number {
  if (xMm < 0 || xMm >= g.areaWidthMm || yMm < 0 || yMm >= g.areaHeightMm) return -1;
  return Math.min(g.nStrips - 1, Math.floor(xMm / stripWidthMm(g)));
}

/** 원끼리 띄울 최소 간격: 선 두께 1개 (표준은 "겹치지 않음"만 규정) */
function minGapMm(g: Geometry): number {
  return g.strokeMm;
}

function overlaps(c: Circle, others: readonly Circle[], gap: number): boolean {
  return others.some((o) => Math.hypot(c.x - o.x, c.y - o.y) < c.r + o.r + gap);
}

/**
 * 한 화면 생성. 타겟은 지정한 영역 안에 완전히 들어가고,
 * 방해원은 표시 영역 어디든(영역 경계에 걸쳐도 됨) 겹치지 않게 놓인다.
 */
export function generateScreen(g: Geometry, rng: Rng, targetStrip: number): Screen {
  const tr = g.targetDiameterMm / 2;
  const dr = g.distractorDiameterMm / 2;
  const sw = stripWidthMm(g);
  if (sw < 2 * tr) throw new Error('영역 폭이 타겟보다 좁습니다');
  if (targetStrip < 0 || targetStrip >= g.nStrips) throw new Error(`잘못된 영역 번호: ${targetStrip}`);
  const gap = minGapMm(g);

  for (let restart = 0; restart < MAX_SCREEN_RESTARTS; restart++) {
    const x0 = targetStrip * sw;
    const target: Circle = {
      x: uniform(rng, x0 + tr, x0 + sw - tr),
      y: uniform(rng, tr, g.areaHeightMm - tr),
      r: tr,
    };
    const placed: Circle[] = [target];
    const distractors: Circle[] = [];
    while (distractors.length < g.nDistractors) {
      let ok = false;
      for (let t = 0; t < MAX_TRIES_PER_CIRCLE; t++) {
        const c: Circle = {
          x: uniform(rng, dr, g.areaWidthMm - dr),
          y: uniform(rng, dr, g.areaHeightMm - dr),
          r: dr,
        };
        if (!overlaps(c, placed, gap)) {
          placed.push(c);
          distractors.push(c);
          ok = true;
          break;
        }
      }
      if (!ok) break;
    }
    if (distractors.length === g.nDistractors) return { target, targetStrip, distractors };
  }
  throw new Error('원 배치에 실패했습니다');
}

/** 영역 번호를 "섞은 한 묶음"씩 내보내 타겟 위치를 균형 있게 분배 */
export function createStripScheduler(rng: Rng, nStrips: number): () => number {
  const all = Array.from({ length: nStrips }, (_, i) => i);
  let bag: number[] = [];
  return () => {
    if (bag.length === 0) bag = shuffle(rng, all);
    return bag.pop()!;
  };
}
