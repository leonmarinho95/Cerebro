// modules/reading-logic.js
// Lógica pura da Leitura (sem Firestore, sem DOM).

import { normalizeSearch } from "../lib/util.js";
import { todayKey } from "../lib/dates.js";

export const UNITS = [["page", "Páginas"], ["chapter", "Capítulos"]];
export const STEPS = { page: [5, 10, 20], chapter: [1, 2] };

export function unitLabel(unit, n) {
  if (unit === "chapter") return n === 1 ? "capítulo" : "capítulos";
  return n === 1 ? "página" : "páginas";
}
export const leftOf = (b) => Math.max(0, b.total - b.current);
export const pctOf = (b) => (b.total ? Math.min(100, Math.round((b.current / b.total) * 100)) : 0);

// "84 de 320 páginas · faltam 236"
export function progressLabel(b, { short = false } = {}) {
  const left = leftOf(b);
  const base = `${b.current} de ${b.total}${short ? "" : ` ${unitLabel(b.unit, b.total)}`}`;
  return left ? `${base} · ${left === 1 ? "falta" : "faltam"} ${left}` : `${base} · completo`;
}

// Leitura de hoje: quanto avançou, ou null se não leu hoje.
export function readToday(b, today = todayKey()) {
  return b.today?.day === today ? Math.max(0, b.current - b.today.from) : null;
}

// Ritmo das últimas leituras que avançaram; null com menos de três.
export function readingsLeft(b, sessions) {
  const gains = sessions.map((s) => s.to - s.from).filter((n) => n > 0).slice(0, 10);
  if (gains.length < 3 || !leftOf(b)) return null;
  return Math.ceil(leftOf(b) / (gains.reduce((a, n) => a + n, 0) / gains.length));
}

// Rotina de leitura já existente, quando há exatamente uma candidata.
export function guessReadingRoutine(routines) {
  const hits = routines.filter((r) => /\b(ler|leitura|leituras|livro|livros)\b/.test(normalizeSearch(r.name)));
  return hits.length === 1 ? hits[0] : null;
}

// O livro atual e a rotina ligada, a partir do que as telas observam.
export function currentReading(books, settings, routines) {
  return {
    book: books.find((b) => b.id === settings.currentId && b.status !== "done") || null,
    routine: routines.find((r) => r.id === settings.routineId) || null,
  };
}

// Constelação do livro: mesmo título, mesmo desenho. Um capítulo = uma
// estrela, quando cabe; páginas são repartidas entre as estrelas.
export function bookStars(book, width, height) {
  const n = book.unit === "chapter" && book.total >= 4 && book.total <= 40 ? book.total : 24;
  let seed = 7;
  for (const c of book.title) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const rows = n > 20 ? 3 : n > 9 ? 2 : 1;
  const perRow = Math.ceil(n / rows);
  const lit = book.total ? Math.floor((book.current / book.total) * n) : 0;
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, n - row * perRow);
    const col = row % 2 ? inRow - 1 - (i % perRow) : i % perRow; // vai e volta
    const w = (width - 36) / inRow, h = (height - 28) / rows;
    return {
      x: 18 + w * (col + 0.5) + (rnd() - 0.5) * w * 0.5,
      y: 14 + h * (row + 0.5) + (rnd() - 0.5) * h * 0.62,
      on: i < lit,
    };
  });
}
