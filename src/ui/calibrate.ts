import { defaultPxPerMm, equivalentPpi, loadCalibration, saveCalibration } from '../calibration';
import { $, app } from './dom';

const RULER_MM = 100;
const CHECK_MM = 50;

export function showCalibration(onDone: () => void): void {
  let pxPerMm = loadCalibration()?.pxPerMm ?? defaultPxPerMm();
  const step = 1 / devicePixelRatio; // 장치 픽셀 1개

  app.innerHTML = `
  <div class="page">
    <h1>화면 보정</h1>
    <p>자를 화면에 대고, 아래 두 세로선의 <b>안쪽 끝 사이</b>가 정확히 <b>${RULER_MM} mm</b>가 되도록 조절하세요.
       (태블릿을 가로로 둔 상태에서 보정)</p>
    <div class="panel" style="padding:32px 24px">
      <div id="ruler" style="position:relative;height:60px"></div>
    </div>
    <div class="actions">
      <button data-d="-20">−20</button><button data-d="-1">−1</button>
      <button data-d="1">+1</button><button data-d="20">+20</button>
      <span style="align-self:center;color:var(--muted)">(장치 픽셀 단위)</span>
    </div>
    <dl class="kv" style="margin-top:16px">
      <dt>보정값</dt><dd id="val"></dd>
    </dl>
    <h2 style="margin-top:24px">확인: 한 변 ${CHECK_MM} mm 정사각형</h2>
    <div id="square" style="border:1px solid #c0c0c0"></div>
    <div class="actions">
      <button id="save" class="primary">저장</button>
      <button id="reset">사양값(274 ppi)으로</button>
      <button id="back">취소</button>
    </div>
  </div>`;

  const render = () => {
    const len = RULER_MM * pxPerMm;
    // 선 두께만큼 바깥에 두어 '안쪽 끝' 사이가 정확히 len 이 되게 함
    $('#ruler').innerHTML = `
      <div style="position:absolute;left:-2px;top:0;width:2px;height:60px;background:#fff"></div>
      <div style="position:absolute;left:0;top:29px;width:${len}px;height:2px;background:#888"></div>
      <div style="position:absolute;left:${len}px;top:0;width:2px;height:60px;background:#fff"></div>`;
    const sq = $('#square');
    sq.style.width = sq.style.height = `${CHECK_MM * pxPerMm}px`;
    $('#val').textContent = `${pxPerMm.toFixed(3)} CSS px/mm  (≈ ${equivalentPpi(pxPerMm).toFixed(1)} ppi, devicePixelRatio ${devicePixelRatio})`;
  };

  app.querySelectorAll<HTMLButtonElement>('[data-d]').forEach((b) =>
    b.addEventListener('click', () => {
      const len = RULER_MM * pxPerMm + Number(b.dataset.d) * step;
      pxPerMm = Math.max(1, len) / RULER_MM;
      render();
    }),
  );
  $('#reset').addEventListener('click', () => {
    pxPerMm = defaultPxPerMm();
    render();
  });
  $('#save').addEventListener('click', () => {
    saveCalibration(pxPerMm);
    onDone();
  });
  $('#back').addEventListener('click', onDone);
  render();
}
