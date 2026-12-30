// modules/today-logic.js
// Lógica pura da tela Hoje (sem Firestore, sem DOM): o que sugerir em
// "Agora" e como desenhar o céu conforme a hora.

import { todayKey, diffDays, shortDate } from "../lib/dates.js";
import { tasksForToday, taskDateState, isDeadline } from "./tasks-logic.js";

/* ---------- Agora ---------- */

export const toMinutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

// Próximo compromisso com hora ainda hoje. events: lista de { ev }.
export function nextTimed(events, nowMin) {
  return events
    .filter(({ ev }) => ev.kind === "once" && ev.time && toMinutes(ev.time) > nowMin)
    .sort((a, b) => a.ev.time.localeCompare(b.ev.time))[0]?.ev || null;
}

// Fila de sugestões: prazos vencidos, prazos de hoje, tarefas de hoje e metas
// pendentes. O que não cabe antes do próximo compromisso vai para o fim do
// seu nível (só quando a tarefa tem duração estimada).
export function nowQueue(tasks, freeMin = null, today = todayKey()) {
  const level = (t) => {
    const s = taskDateState(t, today);
    if (s === "overdue") return 0;
    if (s === "today") return isDeadline(t) ? 1 : 2;
    return 3;
  };
  const fits = (t) => (freeMin !== null && t.durationMin && t.durationMin > freeMin ? 1 : 0);
  return tasksForToday(tasks, today)
    .map((t, i) => ({ t, i }))
    .sort((a, b) => level(a.t) - level(b.t) || fits(a.t) - fits(b.t) || a.i - b.i)
    .map((x) => x.t);
}

// Por que esta tarefa? { text, tone: 'late' | 'due' | 'calm' }
export function reasonFor(task, today = todayKey()) {
  const s = taskDateState(task, today);
  const d = Math.abs(diffDays(today, task.dueDate));
  let r;
  if (s === "overdue") r = { text: d === 1 ? "O prazo venceu ontem" : `O prazo venceu há ${d} dias`, tone: "late" };
  else if (s === "today") r = isDeadline(task) ? { text: "O prazo é hoje", tone: "due" } : { text: "Marcada para hoje", tone: "calm" };
  else r = { text: `Planejada para ${shortDate(task.dueDate)}`, tone: "calm" };
  if (task.snoozeCount >= 3) r.text += ` · adiada ${task.snoozeCount} vezes`;
  return r;
}

export function freeLabel(next, nowMin) {
  if (!next) return "Agora";
  const left = toMinutes(next.time) - nowMin;
  return left <= 45 ? `${next.title} em ${left} min` : `Agora, livre até ${next.time}`;
}

/* ---------- Céu ---------- */

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => {
  const y = hex(b);
  return "#" + hex(a).map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
};
const clamp = (v) => Math.max(0, Math.min(1, v));

// hora, alto do céu, horizonte, morro de trás, morro da frente, sol
const NIGHT = ["#0a0f2a", "#232a58", "#1a2148", "#141a38", "#ff9a5e"];
const TONES = [
  [0, ...NIGHT],
  [4.6, ...NIGHT],
  [6, "#2b3468", "#e08a5e", "#7a5a78", "#4b3f63", "#ffc27a"],
  [9, "#23599a", "#8cc0dc", "#4f86a3", "#33657f", "#ffe08a"],
  [14, "#1f5f9e", "#7fbbd9", "#45829b", "#2f6476", "#ffe79a"],
  [17.4, "#4a3a86", "#f08a56", "#8a4f6e", "#5a3a62", "#ffb45e"],
  [19.6, "#161a42", "#4a3f7c", "#2b2a58", "#1f2146", "#ff9a5e"],
  [23, ...NIGHT],
  [24, ...NIGHT],
];

// h: hora decimal (14.5 = 14h30). Posições de 0 a 1 ao longo do arco.
export function skyAt(h) {
  let i = 0;
  while (i < TONES.length - 2 && h >= TONES[i + 1][0]) i++;
  const [ha, ...a] = TONES[i];
  const [hb, ...b] = TONES[i + 1];
  const [top, horizon, back, front, sun] = a.map((c, k) => mix(c, b[k], clamp((h - ha) / (hb - ha))));
  return {
    top, horizon, back, front, sun,
    day: Math.min(clamp((h - 5.4) / 0.8), clamp((19 - h) / 0.8)),
    night: Math.max(clamp((6.2 - h) / 1.4), clamp((h - 18.6) / 1.4)),
    sunAt: clamp((h - 6) / 12.8),
    moonAt: clamp(((h < 12 ? h + 24 : h) - 18.4) / 11.8),
  };
}

// Lugares das luzes: sempre os mesmos para a mesma ordem, sem cobrir o
// relógio (canto superior esquerdo) nem encostar umas nas outras.
export const MAX_LIGHTS = 30;
export function lightSpots(n, width, clear = 190, from = 0) { // clear: até onde vai o relógio; from: onde as luzes começam
  const spots = [];
  const frac = (v) => v - Math.floor(v);
  for (let k = 1; spots.length < Math.min(n, MAX_LIGHTS) && k < 900; k++) {
    const x = from + (width - from) * (0.05 + 0.9 * frac(k * 0.61803 + 0.2));
    const y0 = x < clear ? 128 : 66;
    const y = y0 + (152 - y0) * frac(k * 0.75488 + 0.1);
    const gap = k < 300 ? 34 : k < 600 ? 22 : 12;
    if (spots.every((s) => Math.hypot(s.x - x, s.y - y) >= gap)) spots.push({ x, y });
  }
  return spots;
}

// Texto escuro ou branco sobre uma cor qualquer (o de maior contraste).
export function inkOn(color) {
  const lum = hex(color).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const L = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
  return (L + 0.05) / 0.0575 >= 1.05 / (L + 0.05) ? "#14171c" : "#ffffff";
}
