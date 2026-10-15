import { type SessionEvent, type SessionMeta, type Summary, type TrialRecord, summarize } from './session';

type Cell = string | number | boolean | null | undefined;
type Row = Record<string, Cell>;

function cell(v: Cell): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(3);
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** UTF-8 BOM 포함 → 엑셀에서 한글이 깨지지 않음 */
export function toCsv(rows: Row[]): string {
  if (rows.length === 0) return '﻿';
  const cols = Object.keys(rows[0]);
  const lines = [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))];
  return '﻿' + lines.join('\r\n') + '\r\n';
}

const iso = (epochMs: number | undefined) => (epochMs === undefined ? '' : new Date(epochMs).toISOString());

function metaColumns(m: SessionMeta): Row {
  return {
    session_id: m.sessionId,
    participant: m.participantId,
    condition: m.condition,
    practice: m.practice,
    input_mode: m.inputMode,
    eye_distance_mm: m.eyeDistanceMm,
    preset: m.preset,
    aspect: m.aspect,
  };
}

export function trialRows(m: SessionMeta, trials: TrialRecord[]): Row[] {
  return trials.map((t) => ({
    ...metaColumns(m),
    trial: t.trial,
    onset_time: iso(t.onsetEpochMs),
    onset_epoch_ms: t.onsetEpochMs,
    response_epoch_ms: t.responseEpochMs,
    rt_ms: t.rtMs,
    target_strip: t.targetStrip,
    response_strip: t.responseStrip,
    correct: t.correct,
    target_x_mm: t.targetXMm,
    target_y_mm: t.targetYMm,
    response_x_mm: t.responseXMm,
    response_y_mm: t.responseYMm,
    keys: t.keys,
    anticipatory: t.anticipatory,
  }));
}

export function eventRows(events: SessionEvent[]): Row[] {
  return events.map((e) => ({
    session_id: e.sessionId,
    time: iso(e.epochMs),
    epoch_ms: e.epochMs,
    type: e.type,
    trial: e.trial,
    detail: e.detail,
  }));
}

export function summaryRow(m: SessionMeta, s: Summary): Row {
  const g = m.geometry;
  return {
    ...metaColumns(m),
    start_time: iso(m.startEpochMs),
    end_time: iso(m.endEpochMs),
    duration_s: s.durationS,
    n_responses: s.nResponses,
    n_correct: s.nCorrect,
    accuracy_pct: s.accuracyPct,
    mean_rt_ms: s.meanRtMs,
    mean_rt_correct_ms: s.meanRtCorrectMs,
    responses_per_min: s.responsesPerMin,
    n_outside_touches: s.nOutsideTouches,
    n_anticipatory: s.nAnticipatory,
    seed: m.seed,
    area_width_mm: g.areaWidthMm,
    area_height_mm: g.areaHeightMm,
    target_diameter_mm: g.targetDiameterMm,
    distractor_diameter_mm: g.distractorDiameterMm,
    stroke_mm: g.strokeMm,
    n_strips: g.nStrips,
    n_distractors: g.nDistractors,
    px_per_mm: m.pxPerMm,
    device_pixel_ratio: m.devicePixelRatio,
    screen_css_px: m.screenCssPx,
    app_version: m.appVersion,
    user_agent: m.userAgent,
  };
}

export interface SessionData {
  meta: SessionMeta;
  trials: TrialRecord[];
  events: SessionEvent[];
}

export function sessionSummaryRow({ meta, trials, events }: SessionData): Row {
  return summaryRow(meta, summarize(meta, trials, events));
}

export function download(filename: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 한 세션 = 시행 / 요약 / 이벤트 CSV 3개 */
export async function downloadSession(data: SessionData): Promise<void> {
  const id = data.meta.sessionId;
  download(`${id}_trials.csv`, toCsv(trialRows(data.meta, data.trials)));
  // 연속 다운로드가 막히지 않도록 간격을 둠
  await new Promise((r) => setTimeout(r, 400));
  download(`${id}_summary.csv`, toCsv([sessionSummaryRow(data)]));
  await new Promise((r) => setTimeout(r, 400));
  download(`${id}_events.csv`, toCsv(eventRows(data.events)));
}
