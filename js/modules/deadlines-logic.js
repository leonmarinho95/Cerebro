// modules/deadlines-logic.js
// Lógica pura dos prazos (sem Firestore, sem DOM).
//
// Prazo NÃO é um tipo à parte: é uma tarefa com dueKind 'deadline'. Ela pode
// ter dois atributos a mais:
//   leadDays    quantos dias antes começa a aparecer em Hoje e em "Preparar"
//   repeat      'none' | 'month' | 'year': ao concluir, nasce a próxima
//   repeatFrom  data de referência da repetição (adiar não a altera)

import { todayKey, diffDays, addDays, addMonths, shortDate, fromDayKey } from "../lib/dates.js";

export const NOW_WINDOW = 7;      // até 7 dias (ou vencido): "Resolver agora"
export const RADAR_DAYS = 180;    // alcance do radar
export const DEFAULT_DEADLINE_LEAD = 7;
export const DEADLINE_LEADS = [
  [7, "7 dias antes"], [30, "30 dias antes"], [90, "3 meses antes"], [180, "6 meses antes"],
];
export const REPEATS = [["none", "Não repete"], ["month", "Todo mês"], ["year", "Todo ano"]];

export const leadOfTask = (t) => (Number.isFinite(t.leadDays) ? t.leadDays : DEFAULT_DEADLINE_LEAD);

// Tarefas abertas com prazo, por proximidade. step = primeiro subitem aberto.
export function deadlineItems(tasks, today = todayKey()) {
  return tasks
    .filter((t) => t.status === "open" && t.dueKind === "deadline" && t.dueDate)
    .map((t) => ({
      id: t.id, title: t.title, date: t.dueDate, leadDays: leadOfTask(t),
      step: (t.checklist || []).find((c) => !c.done)?.text || "",
      days: diffDays(today, t.dueDate), task: t,
    }))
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

// Dia em que o aviso começa (nunca antes de hoje).
export function warnDate(date, leadDays, today = todayKey()) {
  const d = addDays(date, -leadDays);
  return d < today ? today : d;
}

// Data da próxima ocorrência ao concluir, ou null se a tarefa não repete.
// Conta sempre a partir de repeatFrom, então adiar não desloca a série e o
// dia 31 não encolhe. Pula o que já passou.
export function nextRepeatDate(task, today = todayKey()) {
  const { repeat, dueDate, dueKind } = task;
  if (!dueDate || dueKind !== "deadline" || (repeat !== "month" && repeat !== "year")) return null;
  const from = task.repeatFrom || dueDate;
  const after = dueDate > today ? dueDate : today;
  const step = repeat === "year" ? 12 : 1;
  for (let k = 1; k <= 1200; k++) {
    const next = addMonths(from, step * k);
    if (next > after) return next;
  }
  return null;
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
    for (const c of i.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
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
