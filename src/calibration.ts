// 물리 크기 보정: CSS px ↔ mm. 브라우저는 실제 ppi를 알려주지 않으므로 자로 맞춘 값을 저장.

const KEY = 'surt.calibration.v1';
const TAB_S7_PPI = 274;

export interface Calibration {
  /** CSS px / mm */
  pxPerMm: number;
  /** 보정 당시 화면 상태 — 달라지면 다시 보정 */
  fingerprint: string;
  savedAt: string;
}

/** 방향과 무관한 화면 식별값 (해상도·배율이 바뀌면 달라짐) */
export function screenFingerprint(): string {
  const long = Math.max(screen.width, screen.height);
  const short = Math.min(screen.width, screen.height);
  return `${long}x${short}@${devicePixelRatio}`;
}

/** Galaxy Tab S7 사양(274 ppi)으로 추정한 시작값 */
export function defaultPxPerMm(): number {
  return TAB_S7_PPI / 25.4 / devicePixelRatio;
}

/** 보정값을 기기 실제 ppi로 환산 (사양값과 비교용) */
export function equivalentPpi(pxPerMm: number): number {
  return pxPerMm * devicePixelRatio * 25.4;
}

export function loadCalibration(): Calibration | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Calibration | null;
    return c && c.fingerprint === screenFingerprint() && c.pxPerMm > 0 ? c : null;
  } catch {
    return null;
  }
}

export function saveCalibration(pxPerMm: number): void {
  const c: Calibration = { pxPerMm, fingerprint: screenFingerprint(), savedAt: new Date().toISOString() };
  localStorage.setItem(KEY, JSON.stringify(c));
}

/** 가로 방향 기준 전체 화면 크기 (mm) */
export function screenSizeMm(pxPerMm: number): { width: number; height: number } {
  return {
    width: Math.max(screen.width, screen.height) / pxPerMm,
    height: Math.min(screen.width, screen.height) / pxPerMm,
  };
}
