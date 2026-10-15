import { downloadSession, type SessionData } from '../export';
import { summarize } from '../session';
import { getEvents, getTrials, listSessions } from '../storage';
import { $, app, esc, fmt, fmtTime } from './dom';
import { showSessions } from './sessions';
import { showSetup } from './setup';

export async function loadSession(sessionId: string): Promise<SessionData | null> {
  const meta = (await listSessions()).find((m) => m.sessionId === sessionId);
  if (!meta) return null;
  const [trials, events] = await Promise.all([getTrials(sessionId), getEvents(sessionId)]);
  return { meta, trials, events };
}

export async function showResult(sessionId: string): Promise<void> {
  const data = await loadSession(sessionId);
  if (!data) {
    app.innerHTML = `<div class="page"><div class="msg error">세션을 찾을 수 없습니다: ${esc(sessionId)}</div></div>`;
    return;
  }
  const { meta } = data;
  const s = summarize(meta, data.trials, data.events);

  app.innerHTML = `
  <div class="page">
    <h1>세션 종료</h1>
    <div class="grid">
      <div class="panel">
        <h2>결과</h2>
        <dl class="kv">
          <dt>응답 화면 수</dt><dd>${s.nResponses}</dd>
          <dt>정답 수</dt><dd>${s.nCorrect}</dd>
          <dt>정답률</dt><dd>${fmt(s.accuracyPct)} %</dd>
          <dt>평균 RT</dt><dd>${fmt(s.meanRtMs, 0)} ms (정답만 ${fmt(s.meanRtCorrectMs, 0)} ms)</dd>
          <dt>분당 응답 수</dt><dd>${fmt(s.responsesPerMin)}</dd>
          <dt>세션 길이</dt><dd>${fmt(s.durationS)} s</dd>
          <dt>영역 밖 터치</dt><dd>${s.nOutsideTouches}</dd>
          <dt>예측 응답 (&lt;200 ms)</dt><dd>${s.nAnticipatory}</dd>
        </dl>
      </div>
      <div class="panel">
        <h2>세션</h2>
        <dl class="kv">
          <dt>세션 ID</dt><dd>${esc(meta.sessionId)}</dd>
          <dt>참가자</dt><dd>${esc(meta.participantId)}${meta.practice ? ' (연습)' : ''}</dd>
          <dt>조건</dt><dd>${esc(meta.condition) || '—'}</dd>
          <dt>입력</dt><dd>${meta.inputMode === 'touch' ? '터치' : '키패드'}</dd>
          <dt>눈 거리</dt><dd>${meta.eyeDistanceMm} mm</dd>
          <dt>시작</dt><dd>${fmtTime(meta.startEpochMs)}</dd>
        </dl>
      </div>
    </div>
    <div class="actions">
      <button id="export" class="primary">CSV 내보내기</button>
      <button id="next">다음 세션</button>
      <button id="list">세션 목록</button>
    </div>
  </div>`;

  $('#export').addEventListener('click', () => void downloadSession(data));
  $('#next').addEventListener('click', () =>
    showSetup({ participantId: meta.participantId, condition: meta.condition, practice: meta.practice }),
  );
  $('#list').addEventListener('click', () => showSessions());
}
