// modules/events-logic.js
// Lógica pura das Datas (sem Firestore, sem DOM).
//
// Uma Data é algo que ACONTECE num dia — você fazendo algo ou não. Por isso
// não tem checkbox, atraso nem "pendente": aparece quando está perto e some
// quando passa. Dois formatos:
//   - kind 'once'   -> compromisso único: date 'YYYY-MM-DD', time 'HH:MM'|null.
//   - kind 'yearly' -> data anual: month (1-12), day (1-31), year opcional
//                      (nascimento / início, para mostrar idade ou "N anos").
// leadDays: antecedência — quantos dias antes passa a aparecer em
// "Próximos dias" na tela Hoje (0 = só no dia).

import { todayKey, toDayKey, fromDayKey, diffDays, addDays } from "../lib/dates.js";

export const DEFAULT_LEAD = { once: 3, yearly: 7 };
export const LEAD_OPTIONS = [0, 1, 3, 7, 15, 30];

function isLeap(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

// dayKey da data anual num ano específico. 29/02 cai em 28/02 nos anos comuns.
function yearlyKey(ev, year) {
  let day = ev.day;
  if (ev.month === 2 && day === 29 && !isLeap(year)) day = 28;
  return toDayKey(new Date(year, ev.month - 1, day));
}

// Próxima ocorrência (dayKey) a partir de hoje, inclusive. Compromisso que já
// passou retorna null.
export function nextOccurrence(ev, today = todayKey()) {
  if (ev.kind === "once") {
    if (!ev.date) return null;
    return ev.date >= today ? ev.date : null;
  }
  const y = fromDayKey(today).getFullYear();
  const thisYear = yearlyKey(ev, y);
  return thisYear >= today ? thisYear : yearlyKey(ev, y + 1);
}

// Dias até a próxima ocorrência (0 = hoje), ou null se já passou.
export function daysUntil(ev, today = todayKey()) {
  const next = nextOccurrence(ev, today);
  return next ? diffDays(today, next) : null;
}

export function leadOf(ev) {
  return Number.isFinite(ev.leadDays) ? ev.leadDays : DEFAULT_LEAD[ev.kind] ?? 3;
}

// Datas de hoje, ordenadas: compromissos por horário, depois datas anuais.
export function eventsToday(events, today = todayKey()) {
  return events
    .filter((ev) => daysUntil(ev, today) === 0)
    .sort(compareSameDay);
}

// Datas que entram em "Próximos dias": a partir de amanhã, dentro da
// antecedência de cada uma. Retorna [{ ev, date, days }] por proximidade.
export function eventsSoon(events, today = todayKey()) {
  return events
    .map((ev) => ({ ev, date: nextOccurrence(ev, today), days: daysUntil(ev, today) }))
    .filter((x) => x.days !== null && x.days >= 1 && x.days <= leadOf(x.ev))
    .sort((a, b) => a.days - b.days || compareSameDay(a.ev, b.ev));
}

function compareSameDay(a, b) {
  const ta = a.kind === "once" ? (a.time || "99:99") : "99:99z";
  const tb = b.kind === "once" ? (b.time || "99:99") : "99:99z";
  return ta.localeCompare(tb) || (a.title || "").localeCompare(b.title || "", "pt-BR");
}

// Agrupa para a tela de Datas: hoje, próximos 30 dias, mais adiante e
// compromissos que já passaram.
export function groupEvents(events, today = todayKey()) {
  const groups = { today: [], soon: [], later: [], past: [] };
  for (const ev of events) {
    const d = daysUntil(ev, today);
    const item = { ev, date: nextOccurrence(ev, today), days: d };
    if (d === null) groups.past.push(item);
    else if (d === 0) groups.today.push(item);
    else if (d <= 30) groups.soon.push(item);
    else groups.later.push(item);
  }
  const byDays = (a, b) => a.days - b.days || compareSameDay(a.ev, b.ev);
  groups.today.sort(byDays);
  groups.soon.sort(byDays);
  groups.later.sort(byDays);
  groups.past.sort((a, b) => (b.ev.date || "").localeCompare(a.ev.date || ""));
  return groups;
}

// "faz 85 anos" (aniversário com ano) ou "12 anos" (outra data anual com ano).
export function yearsLabel(ev, occurrenceKey) {
  if (ev.kind !== "yearly" || !ev.year || !occurrenceKey) return "";
  const n = fromDayKey(occurrenceKey).getFullYear() - ev.year;
  if (n <= 0) return "";
  if (ev.isBirthday) return `faz ${n} ano${n > 1 ? "s" : ""}`;
  return `${n} ano${n > 1 ? "s" : ""}`;
}

export function leadLabel(n) {
  if (n === 0) return "só no dia";
  if (n === 1) return "1 dia antes";
  return `${n} dias antes`;
}

// ---- Google Agenda ----
const pad = (n) => String(n).padStart(2, "0");
const compact = (key) => key.replace(/-/g, "");

// Link "Adicionar ao Google Agenda" (abre o formulário de evento já
// preenchido; o alarme fica por conta do celular). Data anual vira evento
// de dia inteiro com repetição anual.
export function googleCalendarUrl(ev, today = todayKey()) {
  const p = new URLSearchParams({ action: "TEMPLATE", text: ev.title || "" });
  if (ev.kind === "once") {
    if (ev.time) {
      const [h, m] = ev.time.split(":").map(Number);
      const start = `${compact(ev.date)}T${pad(h)}${pad(m)}00`;
      const endH = h + 1; // duração padrão: 1 hora
      const endKey = endH >= 24 ? addDays(ev.date, 1) : ev.date;
      const end = `${compact(endKey)}T${pad(endH % 24)}${pad(m)}00`;
      p.set("dates", `${start}/${end}`);
    } else {
      p.set("dates", `${compact(ev.date)}/${compact(addDays(ev.date, 1))}`);
    }
  } else {
    const first = nextOccurrence(ev, today);
    p.set("dates", `${compact(first)}/${compact(addDays(first, 1))}`);
    p.set("recur", "RRULE:FREQ=YEARLY");
  }
  if (ev.place) p.set("location", ev.place);
  if (ev.notes) p.set("details", ev.notes);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
