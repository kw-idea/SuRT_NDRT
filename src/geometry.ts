// ISO/TS 14198:2019 §5.4 SURT 자극 기하.
// 모든 길이는 mm, 표시 영역 왼쪽 위가 원점.

export type Aspect = '4:3' | '16:9';
export type PresetId = 'iso-table1' | 'iso-example';

export interface Preset {
  id: PresetId;
  label: string;
  targetDeg: number;
  distractorDeg: number;
}

// Hard 고정. 두 프리셋은 표준 안의 서로 다른 Hard 수치.
export const PRESETS: Record<PresetId, Preset> = {
  'iso-table1': {
    id: 'iso-table1',
    label: 'ISO Table 1 (타겟 0.70°, 방해원 0.64°)',
    targetDeg: 0.7,
    distractorDeg: 0.64,
  },
  'iso-example': {
    id: 'iso-example',
    label: 'ISO §5.4.3 예시 (타겟 61′, 방해원 53′)',
    targetDeg: 61 / 60,
    distractorDeg: 53 / 60,
  },
};

export const AREA_WIDTH_DEG = 13;
export const AREA_WIDTH_TOLERANCE_DEG = 1;
export const STROKE_DEG = 0.07;
export const N_DISTRACTORS = 50;
export const N_STRIPS = 8;

export interface GeometryInput {
  eyeDistanceMm: number;
  aspect: Aspect;
  preset: PresetId;
}

export interface Geometry {
  areaWidthMm: number;
  areaHeightMm: number;
  /** 바깥 지름 (테두리 바깥쪽 끝 기준) */
  targetDiameterMm: number;
  distractorDiameterMm: number;
  strokeMm: number;
  nStrips: number;
  nDistractors: number;
}

/** 눈에서 d mm 떨어진 수직 화면 위에서 시각각 deg가 차지하는 길이 */
export function visualAngleToMm(deg: number, eyeDistanceMm: number): number {
  return 2 * eyeDistanceMm * Math.tan((deg * Math.PI) / 360);
}

export function mmToVisualAngle(mm: number, eyeDistanceMm: number): number {
  return (360 / Math.PI) * Math.atan(mm / (2 * eyeDistanceMm));
}

const ASPECT_RATIO: Record<Aspect, number> = { '4:3': 3 / 4, '16:9': 9 / 16 };

export function computeGeometry({ eyeDistanceMm, aspect, preset }: GeometryInput): Geometry {
  if (!(eyeDistanceMm > 0)) throw new Error('눈 거리는 0보다 커야 합니다');
  const p = PRESETS[preset];
  const areaWidthMm = visualAngleToMm(AREA_WIDTH_DEG, eyeDistanceMm);
  return {
    areaWidthMm,
    areaHeightMm: areaWidthMm * ASPECT_RATIO[aspect],
    targetDiameterMm: visualAngleToMm(p.targetDeg, eyeDistanceMm),
    distractorDiameterMm: visualAngleToMm(p.distractorDeg, eyeDistanceMm),
    strokeMm: visualAngleToMm(STROKE_DEG, eyeDistanceMm),
    nStrips: N_STRIPS,
    nDistractors: N_DISTRACTORS,
  };
}

export function fitsScreen(g: Geometry, screenWidthMm: number, screenHeightMm: number): boolean {
  return g.areaWidthMm <= screenWidthMm && g.areaHeightMm <= screenHeightMm;
}

/** 화면에 들어가는 최대 눈 거리 (mm) */
export function maxEyeDistanceMm(aspect: Aspect, screenWidthMm: number, screenHeightMm: number): number {
  const maxWidthMm = Math.min(screenWidthMm, screenHeightMm / ASPECT_RATIO[aspect]);
  return maxWidthMm / (2 * Math.tan((AREA_WIDTH_DEG * Math.PI) / 360));
}
