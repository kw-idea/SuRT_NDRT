import { keyActionFromCode } from '../keypad';
import { stripWidthMm } from '../layout';
import { type SessionConfig, type SessionMeta, SurtRun, type TrialRecord } from '../session';
import { requestPersistence, saveEvent, saveSession, saveTrial } from '../storage';
import { $, app, exitFullscreen } from './dom';
import { showResult } from './result';
import { showSetup } from './setup';

/** 우상단 종료 버튼 한 변 (mm) */
export const STOP_BUTTON_MM = 10;
const STOP_HOLD_MS = 1500;

const BG = 'rgb(0,0,0)';
const CIRCLE = 'rgb(192,192,192)';
const HIGHLIGHT = 'rgb(160,160,160)';

const toEpoch = (perfMs: number) => performance.timeOrigin + perfMs;

function makeSessionId(c: SessionConfig): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const pid = c.participantId.replace(/[^\p{L}\p{N}_-]+/gu, '_');
  return `${pid}_${stamp}`;
}

const INSTRUCTION: Record<SessionConfig['inputMode'], string> = {
  touch: '원들 중 <b>가장 큰 원</b>을 찾아 터치하세요.',
  keypad: '<b>가장 큰 원</b>이 있는 칸으로 ←/→ 키로 이동한 뒤 ↑ 키로 확정하세요.',
};

export function startRun(config: SessionConfig, pxPerMm: number): void {
  app.innerHTML = `
  <div class="run">
    <canvas></canvas>
    <div class="stop" title="길게 눌러 종료"></div>
    <div class="ready">
      <p>${INSTRUCTION[config.inputMode]}</p>
      <p style="font-size:16px;color:#777">종료: 오른쪽 위 구석을 ${STOP_HOLD_MS / 1000}초간 길게 누르기</p>
      <p id="fit" style="font-size:16px;color:#ff5c5c"></p>
      <button id="go">시작</button>
    </div>
  </div>`;

  const root = $('.run');
  const canvas = $<HTMLCanvasElement>('canvas');
  const ctx = canvas.getContext('2d')!;
  const stop = $('.stop');
  const ready = $('.ready');
  const sessionId = makeSessionId(config);

  const persist = (p: Promise<void>) => p.catch((err) => run.log(performance.now(), 'error', `저장 실패: ${err}`));
  const run = new SurtRun(sessionId, config, toEpoch, (e) => {
    // 저장 실패 이벤트 자체는 다시 저장하지 않음 (무한 반복 방지)
    saveEvent(e).catch(() => {});
  });
  const g = run.geometry;

  let ox = 0; // 표시 영역 왼쪽 위 (CSS px)
  let oy = 0;
  let running = false;
  let meta: SessionMeta | null = null;
  let wakeLock: WakeLockSentinel | null = null;

  const mmToPx = (mm: number) => mm * pxPerMm;

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * devicePixelRatio);
    canvas.height = Math.round(h * devicePixelRatio);
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ox = (w - mmToPx(g.areaWidthMm)) / 2;
    oy = (h - mmToPx(g.areaHeightMm)) / 2;
    const side = mmToPx(STOP_BUTTON_MM);
    stop.style.width = stop.style.height = `${side}px`;
    stop.style.setProperty('--hold-ms', `${STOP_HOLD_MS}ms`);
    const fits = ox >= 0 && oy >= 0;
    $('#fit').textContent = fits ? '' : '표시 영역이 화면에 들어가지 않습니다. 설정에서 눈 거리를 줄이세요.';
    $<HTMLButtonElement>('#go').disabled = !fits;
    draw();
  };

  const draw = () => {
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const s = run.screen;
    if (!running || !s) return;
    if (run.highlight !== null) {
      const sw = mmToPx(stripWidthMm(g));
      ctx.fillStyle = HIGHLIGHT;
      ctx.fillRect(ox + run.highlight * sw, oy, sw, mmToPx(g.areaHeightMm));
    }
    // 지름은 바깥 지름 기준 → 선 중심 반지름 = r - 선두께/2
    const lw = mmToPx(g.strokeMm);
    ctx.strokeStyle = CIRCLE;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (const c of [s.target, ...s.distractors]) {
      const x = ox + mmToPx(c.x);
      const y = oy + mmToPx(c.y);
      const r = mmToPx(c.r) - lw / 2;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.stroke();
  };

  const present = () => {
    run.nextScreen();
    requestAnimationFrame((frameMs) => {
      if (!running) return;
      draw();
      run.markOnset(frameMs);
    });
  };

  const responded = (rec: TrialRecord | null) => {
    if (!rec) return;
    persist(saveTrial(rec));
    present();
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!running || !e.isPrimary || config.inputMode !== 'touch') return;
    e.preventDefault();
    responded(run.touch(e.timeStamp, (e.clientX - ox) / pxPerMm, (e.clientY - oy) / pxPerMm));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!running || config.inputMode !== 'keypad' || e.repeat) return;
    const action = keyActionFromCode(e.code);
    if (!action) return;
    e.preventDefault();
    const rec = run.key(e.timeStamp, action);
    if (rec) responded(rec);
    else draw(); // 하이라이트 이동
  };

  const acquireWakeLock = async () => {
    try {
      wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      wakeLock = null; // HTTPS가 아니면 지원 안 됨
    }
  };

  const onVisibility = () => {
    if (!running) return;
    const now = performance.now();
    if (document.visibilityState === 'hidden') run.log(now, 'hidden', '');
    else {
      run.log(now, 'visible', '');
      void acquireWakeLock();
    }
  };

  const onError = (e: ErrorEvent) => run.log(performance.now(), 'error', e.message);

  const begin = () => {
    const startPerf = performance.now();
    meta = {
      ...config,
      sessionId,
      appVersion: __APP_VERSION__,
      pxPerMm,
      devicePixelRatio,
      screenCssPx: `${screen.width}x${screen.height}`,
      userAgent: navigator.userAgent,
      geometry: g,
      startEpochMs: toEpoch(startPerf),
    };
    persist(saveSession(meta));
    void requestPersistence();
    void acquireWakeLock();
    ready.remove();
    running = true;
    run.log(startPerf, 'session_start', '');
    present();
  };

  const finish = () => {
    if (!running || !meta) return;
    running = false;
    const now = performance.now();
    run.end(now);
    run.log(now, 'session_end', '');
    meta.endEpochMs = toEpoch(now);
    const id = meta.sessionId;
    cleanup();
    void wakeLock?.release();
    void exitFullscreen();
    saveSession(meta)
      .catch((err) => alert(`세션 저장 실패: ${err}`))
      .finally(() => showResult(id));
  };

  // 종료 버튼: 길게 눌러야 동작 (참가자 오터치 방지)
  let holdTimer: number | undefined;
  const cancelHold = () => {
    clearTimeout(holdTimer);
    stop.classList.remove('holding');
  };
  stop.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    stop.setPointerCapture(e.pointerId);
    stop.classList.add('holding');
    holdTimer = window.setTimeout(() => {
      cancelHold();
      if (running) finish();
      else {
        // 시작 전이면 설정 화면으로
        cleanup();
        void exitFullscreen();
        showSetup(config);
      }
    }, STOP_HOLD_MS);
  });
  stop.addEventListener('pointerup', cancelHold);
  stop.addEventListener('pointercancel', cancelHold);

  const cleanup = () => {
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', resize);
    window.removeEventListener('error', onError);
    document.removeEventListener('visibilitychange', onVisibility);
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', resize);
  window.addEventListener('error', onError);
  document.addEventListener('visibilitychange', onVisibility);
  $('#go').addEventListener('click', begin);
  resize();
}
