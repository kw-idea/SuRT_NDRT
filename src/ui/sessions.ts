import { download, downloadSession, sessionSummaryRow, toCsv } from '../export';
import { summarize } from '../session';
import { getEvents, getTrials, listSessions } from '../storage';
import { $, app, esc, fmt, fmtTime } from './dom';
import { showSetup } from './setup';

export async function showSessions(): Promise<void> {
  const metas = await listSessions();
  const all = await Promise.all(
    metas.map(async (meta) => {
      const [trials, events] = await Promise.all([getTrials(meta.sessionId), getEvents(meta.sessionId)]);
      return { meta, trials, events };
    }),
  );

  const rows = all
    .map(({ meta, trials, events }, i) => {
      const s = summarize(meta, trials, events);
      return `<tr>
        <td>${fmtTime(meta.startEpochMs)}</td>
        <td>${esc(meta.participantId)}${meta.practice ? ' <small>(연습)</small>' : ''}</td>
        <td>${esc(meta.condition)}</td>
        <td>${meta.endEpochMs === undefined ? '<span style="color:var(--warn)">미종료</span>' : `${fmt(s.durationS, 0)} s`}</td>
        <td>${s.nResponses}</td>
        <td>${s.nCorrect}</td>
        <td>${fmt(s.accuracyPct)}</td>
        <td>${fmt(s.meanRtMs, 0)}</td>
        <td><button data-i="${i}">CSV</button></td>
      </tr>`;
    })
    .join('');

  app.innerHTML = `
  <div class="page">
    <h1>세션 목록</h1>
    <div class="actions" style="margin:0 0 16px">
      <button id="all" class="primary" ${all.length ? '' : 'disabled'}>전체 세션 요약 CSV</button>
      <button id="back">설정으로</button>
    </div>
    <div class="panel">
      ${
        all.length
          ? `<table>
        <thead><tr><th>시작</th><th>참가자</th><th>조건</th><th>길이</th><th>응답</th><th>정답</th><th>정답률 %</th><th>평균 RT ms</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`
          : '<p style="color:var(--muted)">저장된 세션이 없습니다.</p>'
      }
    </div>
    <p style="color:var(--muted);font-size:14px">데이터는 이 태블릿의 브라우저 저장소에만 있습니다. 실험 후 CSV로 내보내 백업하세요.
    "미종료"는 종료 버튼 없이 앱이 닫힌 세션입니다 (시행 데이터는 남아 있음).</p>
  </div>`;

  app.querySelectorAll<HTMLButtonElement>('[data-i]').forEach((b) =>
    b.addEventListener('click', () => void downloadSession(all[Number(b.dataset.i)])),
  );
  $('#all').addEventListener('click', () => {
    const stamp = new Date().toISOString().slice(0, 10);
    download(`surt_sessions_${stamp}.csv`, toCsv(all.map(sessionSummaryRow)));
  });
  $('#back').addEventListener('click', () => showSetup());
}
