// modules/apps-logic.js
// Resumos dos outros apps (lógica pura, sem Firestore e sem DOM).
// Cada resumo: { items: [{ title, label, tone 'late'|'near'|'ok' }], facts: [texto], empty }
// As regras de cálculo seguem as de cada app, para os dois dizerem o mesmo.

import { todayKey, diffDays, addDays, shortDate, fromDayKey, toDayKey, agoLabel } from "../lib/dates.js";

const monthOf = (day) => day.slice(0, 7);
export function shiftMonth(month, k) {
  const [y, m] = month.split("-").map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}
// Dia 31 em mês curto vira o último dia.
function dayIn(month, day) {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(Math.min(day, new Date(y, m, 0).getDate())).padStart(2, "0")}`;
}
const money = (cents) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
// 'CONTA DE LUZ' -> 'Conta de Luz', como o Capital exibe; siglas ficam.
const ACRONYMS = new Set(["TIM", "PC", "TV", "IPVA", "IPTU", "IR", "IRPF", "INSS", "FGTS", "DARF", "CNH", "GNV", "PIX", "PLR", "CDB", "USB", "SSD", "RJ", "SP"]);
const SMALL = new Set(["de", "da", "do", "das", "dos", "e", "em", "no", "na", "para", "com", "ou", "a", "o"]);
function soft(text) {
  if (!text || text !== text.toUpperCase()) return text;
  return text.replace(/[\p{L}\p{N}]+/gu, (w, at) => {
    const low = w.toLowerCase();
    return ACRONYMS.has(w) || (at && SMALL.has(low)) ? (ACRONYMS.has(w) ? w : low) : low[0].toUpperCase() + low.slice(1);
  });
}

function dueLabel(days) {
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  if (days === -1) return "venceu ontem";
  return days < 0 ? `venceu há ${-days} dias` : `em ${days} dias`;
}

/* ---------- Capital ---------- */
export const BILL_AHEAD = 5;  // mesma antecedência do Capital
const BILL_LATE = 7;          // vencidas sem marca: por quantos dias lembrar
const CARD_AHEAD = 7;

// Período de lançamentos necessário para a fatura e o mês.
export function capitalRange(today = todayKey()) {
  const m = monthOf(today);
  return { from: `${shiftMonth(m, -1)}-01`, to: `${shiftMonth(m, 1)}-31`, monthFrom: `${m}-01`, monthTo: `${m}-31` };
}

function closingDay(month, card) {
  const exc = card.excecoes?.[month];
  return /^\d{4}-\d{2}-\d{2}$/.test(exc || "") ? exc : dayIn(month, card.fechamento);
}
function invoiceMonth(g, card) {
  if (g.faturaMes) return g.faturaMes;
  const day = g.dataCompra || g.data;
  if (!day) return null;
  let m = shiftMonth(monthOf(day), -3);
  for (let i = 0; i < 14 && closingDay(m, card) < day; i++) m = shiftMonth(m, 1);
  return m;
}

export function capitalSummary({ fixos, gastos, ganhos, app, cartao }, showValues, today = todayKey()) {
  const marks = { ...(cartao?.resolvidos || {}), ...(app?.resolvidos || {}) };
  const month = monthOf(today);
  // Só cobra conta vencida de quem usa a marca de conferida.
  const usesMarks = Object.keys(marks).some((k) => marks[k] && (k.endsWith(`:${month}`) || k.endsWith(`:${shiftMonth(month, -1)}`)));
  const bills = [];
  for (const f of fixos) {
    const day = Number(f.vencimento);
    if (!Number.isInteger(day) || day < 1 || day > 31) continue;
    for (const m of [shiftMonth(month, -1), month, shiftMonth(month, 1)]) {
      const date = dayIn(m, day);
      const days = diffDays(today, date);
      if (days > BILL_AHEAD || days < (usesMarks ? -BILL_LATE : 0) || marks[`${f.id}:${m}`]) continue;
      bills.push({ name: f.gasto || "", days, date, value: f.valor });
    }
  }
  if (cartao?.fechamento) {
    const due = [month, shiftMonth(month, 1)].map((m) => ({ m, date: dayIn(m, cartao.vencimento || 8) })).find((x) => x.date >= today);
    const total = gastos.filter((g) => g.forma === "credito" && invoiceMonth(g, cartao) === due.m).reduce((a, g) => a + (g.valor || 0), 0);
    const days = diffDays(today, due.date);
    // Se a fatura já é um fixo ou lembrete no mesmo dia, não repete.
    const twin = bills.some((b) => b.date === due.date && /cart[aã]o|fatura/i.test(b.name));
    if (total > 0 && days <= CARD_AHEAD && !twin) bills.push({ name: "Fatura do cartão", days, date: due.date, value: total });
  }
  const items = bills.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name, "pt-BR")).map((b) => ({
    title: soft(b.name) + (showValues && Number.isInteger(b.value) ? ` · ${money(b.value)}` : ""),
    label: dueLabel(b.days),
    tone: b.days < 0 ? "late" : b.days <= 1 ? "near" : "ok",
  }));
  const facts = [];
  if (showValues) {
    const sum = (list) => list.filter((i) => i.data && monthOf(i.data) === month).reduce((a, i) => a + (i.valor || 0), 0);
    const inn = sum(ganhos), out = sum(gastos);
    if (inn || out) facts.push(`No mês: ${money(inn)} de ganhos, ${money(out)} de gastos`);
  }
  return { items, facts, empty: `Nenhuma conta até ${shortDate(addDays(today, BILL_AHEAD))}.` };
}

/* ---------- Garagem ---------- */
const num = (v) => { if (v === undefined || v === null || v === "") return null; const n = Number(String(v).replace(",", ".")); return Number.isNaN(n) ? null : n; };
const km = (n) => `${Math.abs(Math.round(n)).toLocaleString("pt-BR")} km`;

function dateOf(v) {
  const s = String(v || "");
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function garageSummary({ tarefas, config }, today = todayKey()) {
  const now = num(config?.km_atual) || 0;
  const items = [];
  for (const t of tarefas) {
    const everyKm = num(t.freq_km), everyDays = num(t.freq_dias), lastKm = num(t.ult_km), last = dateOf(t.ult_data);
    // Cuidados de até 30 dias (calibrar, limpar) ficam só na Garagem.
    if (everyDays && everyDays <= 30) continue;
    const leftKm = lastKm !== null && everyKm ? lastKm + everyKm - now : null;
    const leftDays = last && everyDays ? diffDays(today, addDays(last, Math.round(everyDays))) : null;
    const lateKm = leftKm !== null && leftKm <= 0, lateDays = leftDays !== null && leftDays <= 0;
    const nearKm = leftKm !== null && leftKm <= Math.max(everyKm * 0.1, 200), nearDays = leftDays !== null && leftDays <= 15;
    if (!(lateKm || lateDays || nearKm || nearDays)) continue;
    const byDays = lateDays || (!lateKm && nearDays);
    items.push({
      title: [t.tarefa, t.componente].filter(Boolean).join(" · "),
      label: byDays ? dueLabel(leftDays) : leftKm < 0 ? `passou ${km(leftKm)}` : leftKm === 0 ? "agora" : `faltam ${km(leftKm)}`,
      tone: lateKm || lateDays ? "late" : "near",
      sort: (lateKm || lateDays ? 0 : 1e6) + (leftDays ?? leftKm),
    });
  }
  items.sort((a, b) => a.sort - b.sort);
  return { items, facts: [], empty: "Nenhuma manutenção vencida ou próxima." };
}

/* ---------- Gradus ---------- */
export function mondayOf(day) {
  return addDays(day, -((fromDayKey(day).getDay() + 6) % 7));
}

export function gymSummary({ sessions, workouts, mind, user }, today = todayKey()) {
  const prefs = user?.prefs || {};
  const monday = mondayOf(today);
  const list = [...sessions].sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt || 0) - (a.startedAt || 0));
  const done = list.filter((s) => s.status === "done");
  const active = list.find((s) => s.status === "active");
  const items = [];
  if (active) {
    items.push({ title: active.workoutName || "Treino", label: "em andamento", tone: "near" });
  } else if (done[0]?.date === today) {
    items.push({ title: done[0].workoutName || "Treino", label: "feito hoje ✓", tone: "ok" });
  } else {
    // A ficha seguinte, na ordem, à última treinada (regra do Gradus).
    const plans = [...workouts].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name, "pt-BR"));
    const prev = done.find((s) => s.workoutId);
    const next = plans.length ? plans[(plans.findIndex((w) => w.id === prev?.workoutId) + 1) % plans.length] : null;
    if (next) items.push({ title: `Próximo: ${next.name}`, label: done[0] ? `treinou ${agoLabel(done[0].date, today)}` : "", tone: "ok" });
  }
  const facts = [];
  const goal = prefs.weeklyGoal || 3;
  const count = done.filter((s) => s.date >= monday).length;
  if (done.length || items.length) facts.push(count >= goal ? `Meta da semana batida: ${count} de ${goal} treinos` : `${count} de ${goal} treinos nesta semana`);
  const days = new Set(mind.filter((e) => e.date >= monday).map((e) => e.date)).size;
  if (days) facts.push(`Mente: ${days} de ${prefs.mindGoal || 5} dias nesta semana`);
  return { items, facts, empty: "Nenhuma ficha de treino ainda." };
}

/* ---------- Monitor ---------- */
const EVENT_AHEAD = 7;
export function investSummary({ resumo }, showValues, today = todayKey()) {
  let now = null;
  try { now = JSON.parse(resumo?.dados || "null")?.atual; } catch { /* formato inesperado: sem resumo */ }
  if (!now) return { items: [], facts: [], empty: "Ainda sem dados do programa." };
  const made = resumo.gerado_em?.toDate ? toDayKey(resumo.gerado_em.toDate()) : null;
  const age = made ? Math.max(0, diffDays(made, today)) : 0;
  // dias_ate foi contado no dia em que o programa rodou: desconta a idade.
  const events = (now.proximos_eventos || [])
    .map((e) => ({ title: e.descricao || "", days: Number.isFinite(e.dias_ate) ? e.dias_ate - age : null }))
    .filter((e) => e.days !== null && e.days >= 0 && e.days <= EVENT_AHEAD)
    .sort((a, b) => a.days - b.days)
    .map((e) => ({ title: e.title, label: dueLabel(e.days), tone: "ok" }));
  const alerts = (now.alertas || []).map((a) => ({ title: [a.ticker, a.descricao].filter(Boolean).join(" "), label: "alerta", tone: "near" }));
  const facts = [];
  const p = now.patrimonio;
  if (showValues && Number.isFinite(p?.total)) {
    const pct = Number.isFinite(p.ganho_pct) ? ` · ganho de ${p.ganho_pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "";
    facts.push(`Patrimônio: ${money(p.total * 100)}${pct}`);
  }
  if (made) facts.push(`Dados de ${age === 0 ? "hoje" : age === 1 ? "ontem" : `${age} dias atrás`}`);
  return { items: [...alerts, ...events], facts, empty: "Nenhum alerta nem evento nos próximos 7 dias." };
}

export function summarize(id, data, showValues, today = todayKey()) {
  switch (id) {
    case "capital": return capitalSummary(data, showValues, today);
    case "garagem": return garageSummary(data, today);
    case "gradus": return gymSummary(data, today);
    case "monitor": return investSummary(data, showValues, today);
    default: return { items: [], facts: [], empty: "" };
  }
}
