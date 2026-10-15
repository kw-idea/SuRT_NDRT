import { describe, expect, it } from 'vitest';
import { keyActionFromCode, moveHighlight } from '../src/keypad';
import { stripWidthMm } from '../src/layout';
import { type SessionConfig, SurtRun, summarize } from '../src/session';

const config = (over: Partial<SessionConfig> = {}): SessionConfig => ({
  participantId: 'P01',
  condition: 'test',
  practice: false,
  eyeDistanceMm: 700,
  aspect: '4:3',
  preset: 'iso-table1',
  inputMode: 'touch',
  seed: 123,
  ...over,
});

const EPOCH0 = 1_700_000_000_000;
const toEpoch = (t: number) => EPOCH0 + t;

/** 영역 i 의 가운데 x (mm) */
const stripCenter = (run: SurtRun, i: number) => (i + 0.5) * stripWidthMm(run.geometry);

describe('moveHighlight (ISO §5.4.1)', () => {
  it('첫 입력은 중앙선 바로 왼쪽/오른쪽', () => {
    expect(moveHighlight(null, 'left', 8)).toBe(3);
    expect(moveHighlight(null, 'right', 8)).toBe(4);
  });
  it('한 칸씩 이동, 양 끝에서 멈춤', () => {
    expect(moveHighlight(3, 'left', 8)).toBe(2);
    expect(moveHighlight(0, 'left', 8)).toBe(0);
    expect(moveHighlight(6, 'right', 8)).toBe(7);
    expect(moveHighlight(7, 'right', 8)).toBe(7);
  });
  it('키 매핑', () => {
    expect(keyActionFromCode('ArrowLeft')).toBe('left');
    expect(keyActionFromCode('Numpad6')).toBe('right');
    expect(keyActionFromCode('ArrowUp')).toBe('confirm');
    expect(keyActionFromCode('ArrowDown')).toBe('confirm');
    expect(keyActionFromCode('KeyA')).toBeNull();
  });
});

describe('SurtRun 터치', () => {
  it('타겟 영역 터치 = 정답, RT = 응답 - 제시', () => {
    const run = new SurtRun('s1', config(), toEpoch);
    const s = run.nextScreen();
    run.markOnset(1000);
    const rec = run.touch(3500, stripCenter(run, s.targetStrip), 10)!;
    expect(rec.correct).toBe(true);
    expect(rec.rtMs).toBe(2500);
    expect(rec.onsetEpochMs).toBe(EPOCH0 + 1000);
    expect(rec.responseEpochMs).toBe(EPOCH0 + 3500);
    expect(rec.trial).toBe(1);
    expect(rec.anticipatory).toBe(false);
    expect(run.awaitingResponse).toBe(false);
  });

  it('다른 영역 터치 = 오답', () => {
    const run = new SurtRun('s1', config(), toEpoch);
    const s = run.nextScreen();
    run.markOnset(0);
    const wrong = (s.targetStrip + 1) % 8;
    const rec = run.touch(900, stripCenter(run, wrong), 10)!;
    expect(rec.correct).toBe(false);
    expect(rec.responseStrip).toBe(wrong);
  });

  it('영역 밖 터치는 응답으로 치지 않고 이벤트로 기록', () => {
    const run = new SurtRun('s1', config(), toEpoch);
    run.nextScreen();
    run.markOnset(0);
    expect(run.touch(500, -5, 10)).toBeNull();
    expect(run.awaitingResponse).toBe(true);
    expect(run.events.map((e) => e.type)).toEqual(['outside_touch']);
  });

  it('제시 전 입력은 무시', () => {
    const run = new SurtRun('s1', config(), toEpoch);
    run.nextScreen();
    expect(run.touch(5, 10, 10)).toBeNull();
    expect(run.trials).toHaveLength(0);
    expect(run.events[0].type).toBe('input_before_onset');
  });

  it('200 ms 미만 응답은 예측 응답 플래그', () => {
    const run = new SurtRun('s1', config(), toEpoch);
    const s = run.nextScreen();
    run.markOnset(0);
    expect(run.touch(150, stripCenter(run, s.targetStrip), 10)!.anticipatory).toBe(true);
  });

  it('같은 시드 → 같은 타겟 순서', () => {
    const seq = (seed: number) => {
      const run = new SurtRun('s', config({ seed }), toEpoch);
      return Array.from({ length: 16 }, () => run.nextScreen().targetStrip);
    };
    expect(seq(5)).toEqual(seq(5));
    expect(seq(5)).not.toEqual(seq(6));
  });

  it('응답 전 종료된 화면은 aborted_screen 이벤트만 남김', () => {
    const run = new SurtRun('s1', config(), toEpoch);
    run.nextScreen();
    run.markOnset(0);
    run.end(4000);
    expect(run.trials).toHaveLength(0);
    expect(run.events.at(-1)!.type).toBe('aborted_screen');
  });
});

describe('SurtRun 키패드', () => {
  it('하이라이트 이동 후 확정', () => {
    const run = new SurtRun('s1', config({ inputMode: 'keypad' }), toEpoch);
    const s = run.nextScreen();
    run.markOnset(0);
    // 타겟 영역까지 이동
    const first = s.targetStrip < 4 ? 'left' : 'right';
    expect(run.key(100, first)).toBeNull();
    while (run.highlight !== s.targetStrip) run.key(200, s.targetStrip < run.highlight! ? 'left' : 'right');
    const rec = run.key(1200, 'confirm')!;
    expect(rec.correct).toBe(true);
    expect(rec.rtMs).toBe(1200);
    expect(rec.keys.endsWith('C')).toBe(true);
    expect(rec.responseXMm).toBeNull();
  });

  it('하이라이트 없이 확정은 무시', () => {
    const run = new SurtRun('s1', config({ inputMode: 'keypad' }), toEpoch);
    run.nextScreen();
    run.markOnset(0);
    expect(run.key(100, 'confirm')).toBeNull();
    expect(run.events[0].type).toBe('confirm_without_highlight');
  });

  it('다음 화면에서 하이라이트 초기화', () => {
    const run = new SurtRun('s1', config({ inputMode: 'keypad' }), toEpoch);
    run.nextScreen();
    run.markOnset(0);
    run.key(10, 'left');
    run.key(20, 'confirm');
    run.nextScreen();
    expect(run.highlight).toBeNull();
  });
});

describe('summarize', () => {
  it('결과변수 계산', () => {
    const run = new SurtRun('s1', config(), toEpoch);
    let t = 0;
    for (let i = 0; i < 10; i++) {
      const s = run.nextScreen();
      run.markOnset(t);
      t += 2000;
      const strip = i < 8 ? s.targetStrip : (s.targetStrip + 1) % 8; // 8 정답, 2 오답
      run.touch(t, stripCenter(run, strip), 10);
    }
    run.nextScreen();
    run.markOnset(t);
    run.touch(t + 10, -1, 0); // 영역 밖
    const sum = summarize({ startEpochMs: EPOCH0, endEpochMs: EPOCH0 + 30_000 }, run.trials, run.events);
    expect(sum.nResponses).toBe(10);
    expect(sum.nCorrect).toBe(8);
    expect(sum.accuracyPct).toBe(80);
    expect(sum.meanRtMs).toBe(2000);
    expect(sum.meanRtCorrectMs).toBe(2000);
    expect(sum.durationS).toBe(30);
    expect(sum.responsesPerMin).toBe(20);
    expect(sum.nOutsideTouches).toBe(1);
    expect(sum.nAnticipatory).toBe(0);
  });

  it('응답 없음', () => {
    const sum = summarize({ startEpochMs: 0 }, [], []);
    expect(sum.nResponses).toBe(0);
    expect(sum.accuracyPct).toBeNull();
    expect(sum.meanRtMs).toBeNull();
    expect(sum.responsesPerMin).toBeNull();
  });
});
