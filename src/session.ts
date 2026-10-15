import { type Aspect, type Geometry, type PresetId, computeGeometry } from './geometry';
import { type KeyAction, moveHighlight } from './keypad';
import { type Screen, createStripScheduler, generateScreen, stripAt } from './layout';
import { createRng } from './random';

export type InputMode = 'touch' | 'keypad';

export const ANTICIPATORY_RT_MS = 200;

export interface SessionConfig {
  participantId: string;
  condition: string;
  practice: boolean;
  eyeDistanceMm: number;
  aspect: Aspect;
  preset: PresetId;
  inputMode: InputMode;
  seed: number;
}

export interface SessionMeta extends SessionConfig {
  sessionId: string;
  appVersion: string;
  pxPerMm: number;
  devicePixelRatio: number;
  screenCssPx: string;
  userAgent: string;
  geometry: Geometry;
  startEpochMs: number;
  endEpochMs?: number;
}

export interface TrialRecord {
  sessionId: string;
  trial: number;
  targetStrip: number;
  targetXMm: number;
  targetYMm: number;
  onsetEpochMs: number;
  responseEpochMs: number;
  rtMs: number;
  responseStrip: number;
  /** 터치 지점 (키패드 모드는 null) */
  responseXMm: number | null;
  responseYMm: number | null;
  /** 키패드 입력 순서, 예: "R R L C" (터치 모드는 빈 문자열) */
  keys: string;
  correct: boolean;
  anticipatory: boolean;
}

export type SessionEventType =
  | 'session_start'
  | 'session_end'
  | 'outside_touch'
  | 'confirm_without_highlight'
  | 'input_before_onset'
  | 'aborted_screen'
  | 'hidden'
  | 'visible'
  | 'error';

export interface SessionEvent {
  sessionId: string;
  epochMs: number;
  type: SessionEventType;
  trial: number;
  detail: string;
}

/** performance.now() 기준 시각 → epoch ms */
export type ToEpoch = (perfMs: number) => number;

const KEY_LABEL: Record<KeyAction, string> = { left: 'L', right: 'R', confirm: 'C' };

/**
 * 시행 진행 상태 머신 (DOM과 무관 → 단위 테스트 가능).
 * nextScreen() → 화면을 그린 뒤 markOnset() → 응답(touch/key) → 다음 화면.
 */
export class SurtRun {
  readonly geometry: Geometry;
  readonly trials: TrialRecord[] = [];
  readonly events: SessionEvent[] = [];
  screen: Screen | null = null;
  /** 키패드 하이라이트 (null = 미표시) */
  highlight: number | null = null;

  private onsetPerfMs: number | null = null;
  private keys: KeyAction[] = [];
  private readonly rng;
  private readonly nextStrip;

  constructor(
    readonly sessionId: string,
    readonly config: SessionConfig,
    private readonly toEpoch: ToEpoch,
    private readonly onEvent?: (e: SessionEvent) => void,
  ) {
    this.geometry = computeGeometry(config);
    this.rng = createRng(config.seed);
    this.nextStrip = createStripScheduler(this.rng, this.geometry.nStrips);
  }

  get trialNumber(): number {
    return this.trials.length + 1;
  }

  get awaitingResponse(): boolean {
    return this.onsetPerfMs !== null;
  }

  nextScreen(): Screen {
    this.screen = generateScreen(this.geometry, this.rng, this.nextStrip());
    this.highlight = null;
    this.keys = [];
    this.onsetPerfMs = null;
    return this.screen;
  }

  /** 화면이 그려진 프레임의 시각 */
  markOnset(perfMs: number): void {
    this.onsetPerfMs = perfMs;
  }

  /** 표시 영역 기준 좌표(mm)로 터치. 기록된 시행을 돌려주거나, 무효 입력이면 null */
  touch(perfMs: number, xMm: number, yMm: number): TrialRecord | null {
    if (!this.awaitingResponse) {
      this.log(perfMs, 'input_before_onset', `touch ${xMm.toFixed(1)},${yMm.toFixed(1)}`);
      return null;
    }
    const strip = stripAt(this.geometry, xMm, yMm);
    if (strip < 0) {
      this.log(perfMs, 'outside_touch', `${xMm.toFixed(1)},${yMm.toFixed(1)}`);
      return null;
    }
    return this.record(perfMs, strip, xMm, yMm);
  }

  key(perfMs: number, action: KeyAction): TrialRecord | null {
    if (!this.awaitingResponse) {
      this.log(perfMs, 'input_before_onset', `key ${action}`);
      return null;
    }
    this.keys.push(action);
    if (action !== 'confirm') {
      this.highlight = moveHighlight(this.highlight, action, this.geometry.nStrips);
      return null;
    }
    if (this.highlight === null) {
      this.log(perfMs, 'confirm_without_highlight', '');
      return null;
    }
    return this.record(perfMs, this.highlight, null, null);
  }

  /** 세션 종료. 응답 전이던 화면은 집계에서 빼고 이벤트로만 남김 */
  end(perfMs: number): void {
    if (this.awaitingResponse) {
      this.log(perfMs, 'aborted_screen', `elapsed ${(perfMs - this.onsetPerfMs!).toFixed(0)} ms`);
      this.onsetPerfMs = null;
    }
  }

  log(perfMs: number, type: SessionEventType, detail: string): void {
    const e: SessionEvent = { sessionId: this.sessionId, epochMs: this.toEpoch(perfMs), type, trial: this.trialNumber, detail };
    this.events.push(e);
    this.onEvent?.(e);
  }

  private record(perfMs: number, responseStrip: number, x: number | null, y: number | null): TrialRecord {
    const s = this.screen!;
    const rtMs = perfMs - this.onsetPerfMs!;
    const rec: TrialRecord = {
      sessionId: this.sessionId,
      trial: this.trialNumber,
      targetStrip: s.targetStrip,
      targetXMm: s.target.x,
      targetYMm: s.target.y,
      onsetEpochMs: this.toEpoch(this.onsetPerfMs!),
      responseEpochMs: this.toEpoch(perfMs),
      rtMs,
      responseStrip,
      responseXMm: x,
      responseYMm: y,
      keys: this.keys.map((k) => KEY_LABEL[k]).join(' '),
      correct: responseStrip === s.targetStrip,
      anticipatory: rtMs < ANTICIPATORY_RT_MS,
    };
    this.trials.push(rec);
    this.onsetPerfMs = null;
    return rec;
  }
}

export interface Summary {
  nResponses: number;
  nCorrect: number;
  accuracyPct: number | null;
  meanRtMs: number | null;
  meanRtCorrectMs: number | null;
  durationS: number | null;
  responsesPerMin: number | null;
  nOutsideTouches: number;
  nAnticipatory: number;
}

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function summarize(meta: Pick<SessionMeta, 'startEpochMs' | 'endEpochMs'>, trials: TrialRecord[], events: SessionEvent[]): Summary {
  const nResponses = trials.length;
  const correct = trials.filter((t) => t.correct);
  const durationS = meta.endEpochMs !== undefined ? (meta.endEpochMs - meta.startEpochMs) / 1000 : null;
  return {
    nResponses,
    nCorrect: correct.length,
    accuracyPct: nResponses ? (100 * correct.length) / nResponses : null,
    meanRtMs: mean(trials.map((t) => t.rtMs)),
    meanRtCorrectMs: mean(correct.map((t) => t.rtMs)),
    durationS,
    responsesPerMin: durationS ? (nResponses / durationS) * 60 : null,
    nOutsideTouches: events.filter((e) => e.type === 'outside_touch').length,
    nAnticipatory: trials.filter((t) => t.anticipatory).length,
  };
}
