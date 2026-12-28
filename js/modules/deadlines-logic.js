// modules/deadlines-logic.js
// Lógica pura dos Prazos (sem Firestore, sem DOM).
//
// Um Prazo é algo que VENCE e cobra: passaporte, seguro, exame, garantia.
// Diferente de uma Data (que some quando passa), o prazo continua visível,
// vencido, até ser resolvido.
//   date      dia do vencimento ('YYYY-MM-DD')
//   leadDays  quantos dias antes ele entra em "Preparar"
//   repeat    'none' | 'month' | 'year' (ao resolver, já calcula o próximo)
//
// A tela reúne também as TAREFAS marcadas como prazo (dueKind 'deadline'),
// que já existiam: assim nenhum vencimento fica de fora do radar.

import { todayKey, diffDays, addDays, addMonths, shortDate, fromDayKey } from "../lib/dates.js";

export const NOW_WINDOW = 7;      // até 7 dias (ou vencido): "Resolver agora"
export const RADAR_DAYS = 180;    // alcance do radar
export const DEFAULT_DEADLINE_LEAD = 30;
export const DEADLINE_LEADS = [
  [7, "7 dias antes"], [30, "30 dias antes"], [90, "3 meses antes"], [180, "6 meses antes"],
];
export const REPEATS = [["none", "Não repete"], ["month", "Todo mês"], ["year", "Todo ano"]];

// Junta prazos e tarefas com prazo em uma lista só, por proximidade.
export function deadlineItems(deadlines, tasks = [], today = todayKey()) {
  const a = deadlines.filter((d) => d.active !== false && d.date).map((d) => ({
    kind: "deadline", id: d.id, title: d.title, step: d.step || "", date: d.date,
    leadDays: Number.isFinite(d.leadDays) ? d.leadDays : DEFAULT_DEADLINE_LEAD, src: d,
  }));
  const b = tasks
    .filter((t) => t.status === "open" && t.dueKind === "deadline" && t.dueDate)
    .map((t) => ({ kind: "task", id: t.id, title: t.title, step: "", date: t.dueDate, leadDays: DEFAULT_DEADLINE_LEAD, src: t }));
  return [...a, ...b]
    .map((i) => ({ ...i, days: diffDays(today, i.date) }))
    .sort((x, y) => x.days - y.days || x.title.localeCompare(y.title, "pt-BR"));
}

export function groupDeadlines(items) {
  const g = { now: [], prepare: [], later: [] };
  for (const i of items) {
    if (i.days <= NOW_WINDOW) g.now.push(i);
    else if (i.days <= i.leadDays) g.prepare.push(i);
    else g.later.push(i);
  }
  return g;
}

// 'late' vencido | 'near' até 7 dias | 'ok' o resto. Cor + texto, nunca só cor.
export function urgency(days) {
  return days < 0 ? "late" : days <= NOW_WINDOW ? "near" : "ok";
}

export function daysLabel(days) {
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  if (days === -1) return "venceu ontem";
  const n = Math.abs(days);
  let txt;
  if (n < 60) txt = `${n} dias`;
  else if (n < 700) txt = `${Math.round(n / 30.44)} meses`;
  else txt = `${Math.round(n / 365.25)} anos`;
  return days < 0 ? `há ${txt}` : txt;
}

export function dateLabel(date, today = todayKey()) {
  const y = fromDayKey(date).getFullYear();
  return shortDate(date) + (y !== fromDayKey(today).getFullYear() ? ` ${y}` : "");
}

// Próximo vencimento ao resolver. Conta a partir do vencimento atual e pula
// os que já passaram (resolver com atraso não cria outro prazo vencido).
export function nextDeadlineDate(date, repeat, today = todayKey()) {
  if (repeat !== "month" && repeat !== "year") return null;
  const step = repeat === "year" ? 12 : 1;
  for (let k = 1; k <= 1200; k++) {
    // Direto da data original, para pular meses sem encolher o dia.
    const next = addMonths(date, step * k);
    if (next > today) return next;
  }
  return null;
}

// Dia em que o aviso começa (nunca antes de hoje).
export function warnDate(date, leadDays, today = todayKey()) {
  const d = addDays(date, -leadDays);
  return d < today ? today : d;
}

// ---- Radar ----
// Distância do centro (0 a 1): anéis em 7 dias, 30 dias e 6 meses.
export const RINGS = [[7, 0.375, "7 dias"], [30, 0.6875, "30 dias"], [RADAR_DAYS, 1, "6 meses"]];
export function radarDistance(days) {
  if (days < 0) return 0.17;
  let d0 = 0, r0 = 0.2;
  for (const [d1, r1] of RINGS) {
    if (days <= d1) return r0 + (r1 - r0) * ((days - d0) / (d1 - d0));
    d0 = d1; r0 = r1;
  }
  return 1;
}

// Posições dos pontos: o ângulo sai do id (o mesmo prazo fica sempre na mesma
// direção) e é girado só quando dois pontos ficariam colados.
export function radarPoints(items, radius, minGap = 40) {
  const out = [];
  for (const i of items.filter((x) => x.days <= RADAR_DAYS)) {
    let h = 0;
    for (const c of i.kind + i.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const r = radarDistance(i.days) * radius;
    let best = null;
    for (let k = 0; k < 36; k++) {
      const a = (((h % 360) + k * 137.5) * Math.PI) / 180;
      const p = { item: i, x: Math.cos(a) * r, y: Math.sin(a) * r };
      const gap = Math.min(Infinity, ...out.map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
      if (!best || gap > best.gap) best = { ...p, gap };
      if (gap >= minGap) break;
    }
    out.push(best);
  }
  return out;
}
