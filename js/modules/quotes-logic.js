// modules/quotes-logic.js
// Lógica pura das Frases (sem Firestore, sem DOM). Nenhuma frase fica aqui:
// elas moram na conta do usuário, em users/{uid}/quotes.

import { todayKey, diffDays } from "../lib/dates.js";

export const LOW_STOCK = 5;       // lembrete quando restarem estas inéditas
export const STALE_DAYS = 30;     // ou depois deste tempo sem frase nova
export const REMIND_LATER = 7;    // "Depois": dias até lembrar de novo
export const MAX_IMPORT = 200;    // por importação

// Mesma frase com pontuação, acento ou aspas diferentes = mesma chave.
export function quoteKey(text) {
  return (text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// Frase de hoje: a que já foi sorteada para hoje; senão uma inédita (as
// avulsas mais novas primeiro, depois as importadas em ordem); senão a que
// não aparece há mais tempo.
export function pickQuote(quotes, today = todayKey()) {
  const on = quotes.filter((q) => q.active !== false);
  const current = on.find((q) => q.lastShown === today);
  if (current) return current;
  // Trechos do livro atual se alternam com as outras, em vez de vir em fila.
  const last = [...quotes].sort((a, b) => (b.lastShown || "").localeCompare(a.lastShown || ""))[0];
  const rest = last?.lastShown && last.bookId ? (q) => (q.bookId ? 1 : 0) : () => 0;
  return on.sort((a, b) =>
    (a.lastShown || "").localeCompare(b.lastShown || "") || rest(a) - rest(b) || (a.order || 0) - (b.order || 0))[0] || null;
}

export const unseenCount = (quotes) => quotes.filter((q) => q.active !== false && !q.lastShown).length;

// Texto do lembrete, ou null se não é hora.
export function reminderText(quotes, remindAfter, today = todayKey()) {
  if (!quotes.length || (remindAfter && today < remindAfter)) return null;
  const n = unseenCount(quotes);
  if (n === 0) return "As frases inéditas acabaram. As antigas estão voltando.";
  if (n <= LOW_STOCK) return n === 1 ? "Resta 1 frase inédita." : `Restam ${n} frases inéditas.`;
  const last = quotes.map((q) => q.addedDay || "").sort().pop();
  return last && diffDays(last, today) >= STALE_DAYS ? "Faz um mês que não entra frase nova." : null;
}

export function searchUrl(q) {
  const parts = [q.by, q.text.replace(/[.]$/, ""), q.src, "significado"].filter(Boolean);
  return "https://www.google.com/search?" + new URLSearchParams({ q: parts.join(" ") });
}

/* ---------- Pedido pronto para qualquer IA ---------- */
export function aiPrompt(theme, count) {
  return `Quero frases para refletir, uma por dia${theme.trim() ? `, sobre: ${theme.trim()}` : ""}.
Traga ${count} frases curtas (até 120 caracteres), em português, de autores variados.

Regras:
- Só inclua citação cuja obra e passagem (capítulo, carta, verso) você consiga indicar.
- Se houver dúvida sobre a autoria, deixe de fora. Não invente fontes. Prefiro receber menos frases.
- Escreva você mesmo o significado, a prática e a pergunta, com palavras simples.

Responda somente com um bloco de código JSON, neste formato, sem aspas duplas dentro dos textos:
[
  {
    "frase": "texto da citação",
    "autor": "nome",
    "obra": "obra e passagem",
    "significado": "o que quer dizer, em uma ou duas frases",
    "pratica": "uma ação pequena para fazer hoje",
    "pergunta": "uma pergunta para pensar à noite"
  }
]`;
}

/* ---------- Leitura do que foi colado ou escolhido ---------- */
const FIELDS = {
  text: ["frase", "citacao", "texto", "quote", "text"],
  by: ["autor", "author", "by"],
  src: ["obra", "fonte", "origem", "source", "src"],
  mean: ["significado", "explicacao", "meaning"],
  practice: ["pratica", "practice"],
  ask: ["pergunta", "question"],
};
const unquote = (s) => s.trim().replace(/^["“”«'‘]+|["“”»'’]+$/g, "").trim();

function normalize(o) {
  if (!o || typeof o !== "object") return null;
  const byName = Object.fromEntries(Object.entries(o).map(([k, v]) => [quoteKey(k), v]));
  const q = {};
  for (const [field, names] of Object.entries(FIELDS)) {
    const v = names.map((n) => byName[n]).find((x) => typeof x === "string" || typeof x === "number");
    q[field] = String(v ?? "").trim().slice(0, 800);
  }
  q.text = unquote(q.text).slice(0, 400);
  return q.text ? q : null;
}

const tryJson = (s) => { try { return JSON.parse(s); } catch { return undefined; } };

// Aceita: JSON puro, JSON no meio da resposta de uma IA, resposta cortada
// (aproveita os itens completos) ou linhas "frase — autor, obra".
export function parseQuotes(raw) {
  const s = (raw || "").replace(/^\uFEFF/, "").trim();
  if (!s) return [];
  let data = tryJson(s);
  if (data === undefined) {
    const a = s.indexOf("["), b = s.lastIndexOf("]");
    if (a >= 0 && b > a) data = tryJson(s.slice(a, b + 1).replace(/,\s*([\]}])/g, "$1"));
  }
  if (data && !Array.isArray(data)) data = Object.values(data).find(Array.isArray) || [data];
  if (!Array.isArray(data) || !data.some((x) => x && typeof x === "object")) {
    data = (s.match(/\{[^{}]*\}/g) || []).map((x) => tryJson(x) ?? tryJson(x.replace(/[“”]/g, '"').replace(/,\s*}/g, "}")));
    if (!data.some(Boolean)) data = s.split(/\r?\n/).map(parseLine);
  }
  return data.map(normalize).filter(Boolean).slice(0, MAX_IMPORT);
}

function parseLine(line) {
  const l = line.replace(/^\s*(?:[-*•>]+|\d+[.)])\s+/, "").replace(/\*\*/g, "").trim();
  const m = l.match(/^(.{8,}?)\s+[—–-]\s*([^—–]{2,120})$/) || l.match(/^(["“«].{6,}["”»])\s*[—–-]?\s*(.{0,120})$/);
  if (!m) return null;
  const [autor, ...obra] = m[2].split(/\s*[,(]\s*/);
  return { frase: m[1], autor, obra: obra.join(", ").replace(/\)$/, "") };
}

// Separa o que é novo do que já existe (na coleção ou repetido no próprio lote).
export function splitNew(parsed, existing) {
  const known = new Set(existing.map((q) => quoteKey(q.text)));
  const fresh = [];
  for (const q of parsed) {
    const k = quoteKey(q.text);
    if (known.has(k)) continue;
    known.add(k);
    fresh.push(q);
  }
  return { fresh, repeated: parsed.length - fresh.length };
}
