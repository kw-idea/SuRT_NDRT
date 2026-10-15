import { equivalentPpi, loadCalibration, screenSizeMm } from '../calibration';
import { type Aspect, type Geometry, PRESETS, type PresetId, computeGeometry, maxEyeDistanceMm } from '../geometry';
import { randomSeed } from '../random';
import type { InputMode, SessionConfig } from '../session';
import { $, app, enterFullscreen, esc, fmt } from './dom';
import { showCalibration } from './calibrate';
import { STOP_BUTTON_MM, startRun } from './run';
import { showSessions } from './sessions';

const SETTINGS_KEY = 'surt.settings.v1';
const MIN_EYE_MM = 300;
const MAX_EYE_MM = 1500;

type Saved = Omit<SessionConfig, 'participantId' | 'seed' | 'practice'>;

const DEFAULTS: Saved = {
  condition: '',
  eyeDistanceMm: 700,
  aspect: '4:3',
  preset: 'iso-table1',
  inputMode: 'touch',
};

function loadSaved(): Saved {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

function save(c: SessionConfig): void {
  const { condition, eyeDistanceMm, aspect, preset, inputMode } = c;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ condition, eyeDistanceMm, aspect, preset, inputMode }));
}

/** 표시 영역이 화면에 들어가고, 우상단 종료 버튼 자리가 영역 밖에 남는지 */
export function layoutProblem(g: Geometry, screenW: number, screenH: number): string | null {
  if (g.areaWidthMm > screenW || g.areaHeightMm > screenH) return '표시 영역이 화면보다 큽니다. 눈 거리를 줄이세요.';
  const marginX = (screenW - g.areaWidthMm) / 2;
  const marginY = (screenH - g.areaHeightMm) / 2;
  if (marginX < STOP_BUTTON_MM && marginY < STOP_BUTTON_MM) return '종료 버튼을 둘 여백이 없습니다. 눈 거리를 줄이세요.';
  return null;
}

export function showSetup(prefill?: Partial<SessionConfig>): void {
  const s = { ...loadSaved(), participantId: '', practice: false, ...prefill };
  const cal = loadCalibration();

  app.innerHTML = `
  <div class="page">
    <h1>SuRT 설정</h1>
    <div class="grid">
      <div class="panel">
        <h2>세션</h2>
        <label>참가자 ID <input id="pid" value="${esc(s.participantId)}" autocomplete="off" /></label>
        <label>조건 라벨 <input id="cond" value="${esc(s.condition)}" placeholder="예: NoA-SuRT" autocomplete="off" /></label>
        <label class="check"><input id="practice" type="checkbox" ${s.practice ? 'checked' : ''} /> 연습 세션</label>
        <label>눈–화면 중심 거리 (mm)
          <input id="eye" type="number" inputmode="numeric" min="${MIN_EYE_MM}" max="${MAX_EYE_MM}" step="1" value="${s.eyeDistanceMm}" />
        </label>
        <label>입력 방식
          <select id="input">
            <option value="touch" ${s.inputMode === 'touch' ? 'selected' : ''}>터치 (영역 탭, ISO 변형)</option>
            <option value="keypad" ${s.inputMode === 'keypad' ? 'selected' : ''}>키패드 (ISO, ←/→ 이동 · ↑ 확정)</option>
          </select>
        </label>
        <div class="row">
          <label>표시 영역 비율
            <select id="aspect">
              ${(['4:3', '16:9'] as Aspect[]).map((a) => `<option ${s.aspect === a ? 'selected' : ''}>${a}</option>`).join('')}
            </select>
          </label>
          <label>자극 크기
            <select id="preset">
              ${Object.values(PRESETS).map((p) => `<option value="${p.id}" ${s.preset === p.id ? 'selected' : ''}>${p.label}</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="row">
          <label>시드 <input id="seed" type="number" inputmode="numeric" value="${s.seed ?? randomSeed()}" /></label>
          <button id="reseed" type="button">새 시드</button>
        </div>
      </div>
      <div class="panel">
        <h2>자극 크기 (Hard, 방해원 50개, 8영역)</h2>
        <dl class="kv" id="geo"></dl>
        <h2 style="margin-top:16px">화면 보정</h2>
        <dl class="kv">
          <dt>상태</dt><dd>${cal ? `완료 (${new Date(cal.savedAt).toLocaleDateString('ko-KR')})` : '<span style="color:var(--error)">보정 필요</span>'}</dd>
          ${cal ? `<dt>보정값</dt><dd>${cal.pxPerMm.toFixed(3)} px/mm (≈ ${equivalentPpi(cal.pxPerMm).toFixed(0)} ppi, 사양 274)</dd>` : ''}
        </dl>
        <div id="msg"></div>
      </div>
    </div>
    <div class="actions">
      <button id="start" class="primary">시작</button>
      <button id="calib">화면 보정</button>
      <button id="sessions">세션 목록 / 내보내기</button>
    </div>
  </div>`;

  const read = (): SessionConfig => ({
    participantId: $<HTMLInputElement>('#pid').value.trim(),
    condition: $<HTMLInputElement>('#cond').value.trim(),
    practice: $<HTMLInputElement>('#practice').checked,
    eyeDistanceMm: Number($<HTMLInputElement>('#eye').value),
    aspect: $<HTMLSelectElement>('#aspect').value as Aspect,
    preset: $<HTMLSelectElement>('#preset').value as PresetId,
    inputMode: $<HTMLSelectElement>('#input').value as InputMode,
    seed: Math.trunc(Number($<HTMLInputElement>('#seed').value)) >>> 0,
  });

  const validate = (c: SessionConfig): { error: string | null; warn: string | null } => {
    if (!cal) return { error: '화면 보정을 먼저 하세요.', warn: null };
    if (!(c.eyeDistanceMm >= MIN_EYE_MM && c.eyeDistanceMm <= MAX_EYE_MM))
      return { error: `눈 거리는 ${MIN_EYE_MM}–${MAX_EYE_MM} mm 사이여야 합니다.`, warn: null };
    const { width, height } = screenSizeMm(cal.pxPerMm);
    const problem = layoutProblem(computeGeometry(c), width, height);
    if (problem) return { error: problem, warn: null };
    if (!c.participantId) return { error: '참가자 ID를 입력하세요.', warn: null };
    const warn = c.inputMode === 'touch' && c.eyeDistanceMm > 800 ? '터치 방식인데 거리가 800 mm를 넘습니다. 팔이 닿는지 확인하세요.' : null;
    return { error: null, warn };
  };

  const update = () => {
    const c = read();
    const geo = $('#geo');
    if (c.eyeDistanceMm > 0) {
      const g = computeGeometry(c);
      const max = cal ? maxEyeDistanceMm(c.aspect, screenSizeMm(cal.pxPerMm).width, screenSizeMm(cal.pxPerMm).height) : null;
      geo.innerHTML = `
        <dt>표시 영역 (13°)</dt><dd>${fmt(g.areaWidthMm)} × ${fmt(g.areaHeightMm)} mm</dd>
        <dt>타겟 지름</dt><dd>${fmt(g.targetDiameterMm, 2)} mm</dd>
        <dt>방해원 지름</dt><dd>${fmt(g.distractorDiameterMm, 2)} mm</dd>
        <dt>선 두께</dt><dd>${fmt(g.strokeMm, 2)} mm</dd>
        <dt>영역 폭</dt><dd>${fmt(g.areaWidthMm / g.nStrips)} mm</dd>
        <dt>최대 눈 거리</dt><dd>${max ? `${max.toFixed(0)} mm` : '보정 후 표시'}</dd>`;
    } else geo.innerHTML = '';
    const { error, warn } = validate(c);
    $('#msg').innerHTML = error ? `<div class="msg error">${esc(error)}</div>` : warn ? `<div class="msg warn">${esc(warn)}</div>` : '';
    $<HTMLButtonElement>('#start').disabled = error !== null;
  };

  app.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', update));
  $('#reseed').addEventListener('click', () => {
    $<HTMLInputElement>('#seed').value = String(randomSeed());
  });
  $('#calib').addEventListener('click', () => {
    const current = read(); // 보정 화면이 DOM을 바꾸기 전에 입력값 보관
    showCalibration(() => showSetup(current));
  });
  $('#sessions').addEventListener('click', () => showSessions());
  $('#start').addEventListener('click', () => {
    const c = read();
    if (validate(c).error || !cal) return;
    save(c);
    // 전체화면 요청은 탭 이벤트 안에서 바로 해야 허용됨
    void enterFullscreen();
    startRun(c, cal.pxPerMm);
  });
  update();
}
