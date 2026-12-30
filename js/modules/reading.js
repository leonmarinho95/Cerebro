// modules/reading.js
// Leitura: o livro atual, quanto leu e quanto falta, trechos e estante.

import {
  watchBooks, watchReadingSettings, watchSessions, saveReadingSettings, createBook, updateBook,
  makeCurrent, deleteBook, saveReading, undoReading,
} from "./reading-data.js";
import {
  UNITS, STEPS, unitLabel, leftOf, pctOf, progressLabel, readToday, readingsLeft,
  guessReadingRoutine, currentReading, bookStars,
} from "./reading-logic.js";
import { watchRoutines } from "./routines-data.js";
import { watchQuotes, createQuote } from "./quotes-data.js";
import { openQuoteForm } from "./quotes.js";
import { chipField, wireChips } from "./deadlines.js";
import { openModal, toast, confirmModal } from "../lib/ui.js";
import { escapeHtml } from "../lib/util.js";
import { relativeDayLabel, shortDate } from "../lib/dates.js";
import { icons } from "../lib/icons.js";

const failed = (msg) => (err) => { console.error(err); toast(msg); };

export function renderReading(container, ctx) {
  const { uid } = ctx;
  container.innerHTML = `
    <div class="list-head">
      <p class="list-sub" id="rd-sub">Carregando…</p>
      <button class="btn-add" id="rd-new">${icons.plus}<span>Novo livro</span></button>
    </div>
    <div id="rd-body"></div>`;
  const $ = (s) => container.querySelector(s);
  const st = { books: null, settings: null, routines: null, quotes: [], sessions: [] };
  let watchedId = null;
  let stopSessions = () => {};

  function paint() {
    if (!st.books || !st.settings || !st.routines) return;
    const { book, routine } = currentReading(st.books, st.settings, st.routines);
    if ((book?.id || null) !== watchedId) {
      stopSessions();
      watchedId = book?.id || null;
      st.sessions = [];
      stopSessions = book ? watchSessions(uid, book.id, (s) => { st.sessions = s; paint(); }) : () => {};
    }
    const done = st.books.filter((b) => b.status === "done").sort((a, b) => (b.finishedDay || "").localeCompare(a.finishedDay || ""));
    const paused = st.books.filter((b) => b.status !== "done" && b.id !== book?.id)
      .sort((a, b) => (b.lastReadDay || "").localeCompare(a.lastReadDay || "") || a.title.localeCompare(b.title, "pt-BR"));
    $("#rd-sub").textContent = done.length ? `${done.length} ${done.length === 1 ? "livro terminado" : "livros terminados"}` : "";
    const shelf = (title, list, label) => (list.length ? `
      <div class="section-title">${title}</div>
      ${list.map((b) => `
        <button class="qt-row" data-act="open" data-id="${b.id}">
          <span class="qt-text">${escapeHtml(b.title)}</span>
          <span class="qt-meta"><span>${escapeHtml(b.author)}</span><span>${label(b)}</span></span>
        </button>`).join("")}` : "");
    $("#rd-body").innerHTML =
      `<div class="rd-cols"><div>` +
      (book ? bookCard(book, routine) : emptyCard(st.books.length)) +
      habitRow(st.settings, routine) +
      `</div><div>` +
      (book ? quotesOf(book) + sessionsHtml(book) : "") +
      shelf("Na estante", paused, (b) => progressLabel(b, { short: true })) +
      shelf("Terminados", done, (b) => (b.finishedDay ? shortDate(b.finishedDay) : "")) +
      `</div></div>`;
  }

  function bookCard(b, routine) {
    const got = readToday(b);
    const pace = readingsLeft(b, st.sessions);
    return `
      <section class="book-card">
        ${starsSvg(b)}
        <h2 class="book-title">${escapeHtml(b.title)}</h2>
        ${b.author ? `<p class="book-author">${escapeHtml(b.author)}</p>` : ""}
        <div class="book-nums">
          <div><strong>${b.current}</strong><span>${b.unit === "chapter" ? "capítulos lidos" : "páginas lidas"}</span></div>
          <div><strong>${leftOf(b)}</strong><span>${leftOf(b) === 1 ? "falta" : "faltam"}</span></div>
        </div>
        <div class="bar" role="img" aria-label="${pctOf(b)}% lido"><div class="bar-fill" style="width:${pctOf(b)}%;background:var(--accent)"></div></div>
        ${got !== null || pace ? `<p class="book-note">${[
          got === null ? "" : got ? `Hoje: ${got} ${unitLabel(b.unit, got)}` : "Hoje: leu um pouco",
          pace ? `no ritmo recente, ${pace === 1 ? "falta cerca de 1 leitura" : `faltam cerca de ${pace} leituras`}` : "",
        ].filter(Boolean).join(" · ").replace(/^n/, "N")}</p>` : ""}
        <div class="dl-actions">
          <button class="btn-primary" data-act="log">Registrar</button>
          <button class="btn-ghost" data-act="excerpt" data-id="${b.id}">Guardar trecho</button>
        </div>
        <button class="link-btn quote-link" data-act="open" data-id="${b.id}">Editar livro</button>
      </section>`;
  }

  function quotesOf(b) {
    const list = st.quotes.filter((q) => q.bookId === b.id).sort((x, y) => (y.addedDay || "").localeCompare(x.addedDay || ""));
    if (!list.length) return "";
    return `<div class="section-title">Trechos guardados</div>${list.map((q) => `
      <button class="qt-row" data-act="quote" data-id="${q.id}"><span class="qt-text">${escapeHtml(q.text)}</span>
        <span class="qt-meta"><span>${escapeHtml(q.src || "")}</span></span></button>`).join("")}`;
  }
  function sessionsHtml(b) {
    const list = st.sessions.slice(0, 7);
    if (!list.length) return "";
    return `<div class="section-title">Últimas leituras</div><div class="soon-card">${list.map((s) => {
      const n = Math.max(0, s.to - s.from);
      return `<div class="soon-item"><span class="soon-name">${relativeDayLabel(s.day)}</span><span class="soon-when">${n ? `${n} ${unitLabel(b.unit, n)}` : "um pouco"}</span></div>`;
    }).join("")}</div>`;
  }

  const ctxNow = () => currentReading(st.books, st.settings, st.routines);
  const onClick = (e) => {
    const el = e.target.closest("[data-act]");
    if (!el || !st.books) return;
    const book = st.books.find((b) => b.id === el.dataset.id);
    switch (el.dataset.act) {
      case "log": openReadingLog(uid, ctxNow().book, ctxNow().routine); break;
      case "excerpt": openExcerpt(uid, book); break;
      case "open": openBook(uid, book, { ...ctxNow(), currentId: st.settings.currentId }); break;
      case "quote": openQuoteForm(uid, st.quotes.find((q) => q.id === el.dataset.id)); break;
      case "habit": openHabit(uid, st.settings, st.routines); break;
      case "new": newBook(); break;
    }
  };
  function newBook() {
    if (!st.books) return;
    // Primeiro livro: aproveita a rotina de leitura que já existe.
    const first = st.settings.routineId === undefined ? { routineId: guessReadingRoutine(st.routines)?.id || null } : {};
    openBookForm(uid, null, first);
  }
  container.addEventListener("click", onClick);
  $("#rd-new").addEventListener("click", newBook);

  const unsubs = [
    watchBooks(uid, (v) => { st.books = v; paint(); }),
    watchReadingSettings(uid, (v) => { st.settings = v; paint(); }),
    watchRoutines(uid, (v) => { st.routines = v; paint(); }),
    watchQuotes(uid, (v) => { st.quotes = v; paint(); }),
  ];
  return () => {
    unsubs.forEach((u) => u());
    stopSessions();
    container.removeEventListener("click", onClick);
  };
}

function emptyCard(hasBooks) {
  return `
    <div class="empty" style="margin:20px 0">
      <strong style="display:block;color:var(--text-soft);font-size:1.05rem;margin-bottom:6px">Nenhum livro em leitura</strong>
      ${hasBooks ? "Escolha um da estante ou comece outro." : "Informe o título e o total de páginas ou capítulos."}
      <div style="margin-top:16px"><button class="btn-primary" data-act="new">Começar um livro</button></div>
    </div>`;
}

function habitRow(settings, routine) {
  if (!settings.currentId && !routine && !settings.cue) return "";
  const text = [settings.cue, routine ? `marca a rotina “${routine.name}”` : "sem rotina ligada"].filter(Boolean).join(" · ");
  return `<div class="habit-row"><p>${escapeHtml(text[0].toUpperCase() + text.slice(1))}</p><button class="link-btn" data-act="habit">Ajustar</button></div>`;
}

function starsSvg(b) {
  const W = 320, H = 112;
  const stars = bookStars(b, W, H);
  const lit = stars.filter((s) => s.on);
  return `
    <svg class="book-sky" viewBox="0 0 ${W} ${H}" role="img" aria-label="Constelação do livro: ${pctOf(b)}% acesa">
      ${lit.length > 1 ? `<path d="M${lit.map((s) => `${s.x.toFixed(1)} ${s.y.toFixed(1)}`).join("L")}" fill="none" stroke="#fff" opacity=".45"/>` : ""}
      ${stars.map((s) => (s.on
        ? `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="7" fill="#f2c14e" fill-opacity=".4"/><circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="3" fill="#fff"/>`
        : `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="1.8" fill="#8f98c9"/>`)).join("")}
    </svg>`;
}

/* ---------- Registrar (também aberto pela tela Hoje) ---------- */
export function openReadingLog(uid, book, routine) {
  if (!book) return;
  const chapter = book.unit === "chapter";
  const got = readToday(book);
  const { overlay, close } = openModal(`
    <h2 class="modal-title" style="margin-bottom:4px">${escapeHtml(book.title)}</h2>
    <p class="snz-what">${progressLabel(book)}</p>
    <div class="field">
      <label class="field-label" for="rl-to">${chapter ? "Capítulos lidos até agora" : "Parei na página"}</label>
      <input id="rl-to" type="number" inputmode="numeric" min="0" max="${book.total}" value="${book.current}" />
      <div class="chip-row" style="margin-top:10px">${STEPS[book.unit].map((n) => `<button type="button" class="chip" data-plus="${n}">+${n}</button>`).join("")}</div>
      <p class="freq-preview" id="rl-left" aria-live="polite"></p>
    </div>
    <button class="btn-primary rl-save" id="rl-save">Guardar</button>
    <div class="rl-links">
      <button class="link-btn quote-link" id="rl-little">Li só um pouco, sem contar</button>
      <button class="link-btn quote-link" id="rl-excerpt">Guardar um trecho</button>
      ${got !== null ? '<button class="link-btn quote-link" id="rl-undo">Desfazer a leitura de hoje</button>' : ""}
    </div>
    <div class="modal-actions"><span></span><button class="btn-ghost" id="rl-cancel">Cancelar</button></div>`);
  const $ = (s) => overlay.querySelector(s);
  const input = $("#rl-to");
  input.select();
  const value = () => (input.value.trim() === "" ? NaN : Math.round(+input.value));
  const show = () => {
    const v = value();
    $("#rl-left").textContent = !(v >= 0 && v <= book.total) ? `Entre 0 e ${book.total}`
      : v === book.total ? "Livro completo" : `${book.total - v === 1 ? "Falta" : "Faltam"} ${book.total - v} ${unitLabel(book.unit, book.total - v)}`;
  };
  show();
  input.addEventListener("input", show);
  overlay.querySelectorAll("[data-plus]").forEach((b) => b.addEventListener("click", () => {
    input.value = Math.min(book.total, (value() || 0) + +b.dataset.plus);
    show();
  }));
  function commit(to) {
    const { done, saved } = saveReading(uid, book, to, routine);
    saved.catch(failed("Não foi possível guardar"));
    toast(done ? "Livro terminado. Ele está na sua estante" : to > book.current ? `Guardado ✓ Faltam ${book.total - to}` : "Leitura registrada ✓");
    close();
  }
  $("#rl-save").addEventListener("click", () => {
    const v = value();
    if (!(v >= 0 && v <= book.total)) { input.focus(); toast(`Use um número entre 0 e ${book.total}`); return; }
    commit(v);
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") $("#rl-save").click(); });
  $("#rl-little").addEventListener("click", () => commit(book.current));
  $("#rl-excerpt").addEventListener("click", () => { close(); openExcerpt(uid, book); });
  $("#rl-undo")?.addEventListener("click", () => {
    undoReading(uid, book, routine).catch(failed("Não foi possível desfazer"));
    toast("Leitura de hoje desfeita");
    close();
  });
  $("#rl-cancel").addEventListener("click", close);
}

/* ---------- Trecho ---------- */
function openExcerpt(uid, book) {
  const { overlay, close } = openModal(`
    <h2 class="modal-title" style="margin-bottom:4px">Guardar trecho</h2>
    <p class="snz-what">${escapeHtml(book.title)}. Ele entra no rodízio das frases do dia.</p>
    <label class="field"><span class="field-label">Trecho</span><textarea id="ex-text" rows="4"></textarea></label>
    <label class="field"><span class="field-label">${book.unit === "chapter" ? "Capítulo" : "Página"} (opcional)</span>
      <input id="ex-at" type="text" inputmode="numeric" value="${book.current || ""}" /></label>
    <label class="field"><span class="field-label">O que ele me diz (opcional)</span><textarea id="ex-mean" rows="2"></textarea></label>
    <div class="modal-actions"><button class="btn-ghost" id="ex-cancel">Cancelar</button><button class="btn-primary" id="ex-save">Guardar</button></div>`);
  const $ = (s) => overlay.querySelector(s);
  $("#ex-cancel").addEventListener("click", close);
  $("#ex-save").addEventListener("click", () => {
    const text = $("#ex-text").value.trim();
    if (!text) { $("#ex-text").focus(); toast("Escreva o trecho"); return; }
    const at = $("#ex-at").value.trim();
    createQuote(uid, {
      text, by: book.author, mean: $("#ex-mean").value, bookId: book.id,
      src: book.title + (at ? `, ${book.unit === "chapter" ? "cap." : "p."} ${at}` : ""),
    }).catch(failed("Erro ao guardar"));
    toast("Trecho guardado");
    close();
  });
}

/* ---------- Livro ---------- */
// Da estante: opções antes de editar. O atual vai direto ao formulário.
function openBook(uid, book, { currentId, routine }) {
  if (book.id === currentId) { openBookForm(uid, book); return; }
  const finished = book.status === "done";
  const { overlay, close } = openModal(`
    <h2 class="modal-title" style="margin-bottom:4px">${escapeHtml(book.title)}</h2>
    <p class="snz-what">${escapeHtml([book.author, progressLabel(book)].filter(Boolean).join(" · "))}</p>
    ${starsSvg(book)}
    <button class="btn-primary rl-save" id="bk-go">${finished ? "Reabrir este livro" : "Ler este agora"}</button>
    <div class="rl-links">
      <button class="link-btn quote-link" id="bk-excerpt">Guardar um trecho</button>
      ${finished && readToday(book) !== null ? '<button class="link-btn quote-link" id="bk-undo">Desfazer a leitura de hoje</button>' : ""}
      <button class="link-btn quote-link" id="bk-edit">Editar livro</button>
    </div>
    <div class="modal-actions"><span></span><button class="btn-ghost" id="bk-close">Fechar</button></div>`);
  const on = (id, fn) => overlay.querySelector(id)?.addEventListener("click", () => { close(); fn?.(); });
  on("#bk-close");
  on("#bk-go", () => {
    makeCurrent(uid, book.id).catch(failed("Erro ao trocar"));
    toast("Este é o livro atual. O outro guarda o ponto em que parou");
  });
  on("#bk-excerpt", () => openExcerpt(uid, book));
  on("#bk-undo", () => { undoReading(uid, book, routine).catch(failed("Não foi possível desfazer")); toast("Leitura de hoje desfeita"); });
  on("#bk-edit", () => openBookForm(uid, book));
}

function openBookForm(uid, book, settings = {}) {
  let unit = book?.unit || "page";
  const { overlay, close } = openModal(`
    <h2 class="modal-title">${book ? "Editar livro" : "Novo livro"}</h2>
    <label class="field"><span class="field-label">Título</span><input id="bf-title" type="text" value="${escapeHtml(book?.title || "")}" /></label>
    <label class="field"><span class="field-label">Autor (opcional)</span><input id="bf-author" type="text" value="${escapeHtml(book?.author || "")}" /></label>
    ${chipField("bf-unit", "Contar em", UNITS, unit)}
    <div class="field e-row2">
      <label><span class="field-label">Total</span><input id="bf-total" type="number" inputmode="numeric" min="1" value="${book?.total || ""}" /></label>
      <label><span class="field-label">Já li</span><input id="bf-current" type="number" inputmode="numeric" min="0" value="${book?.current || ""}" placeholder="0" /></label>
    </div>
    <div class="modal-actions">
      ${book ? '<button class="btn-ghost" id="bf-delete">Excluir</button>' : "<span></span>"}
      <div style="display:flex;gap:8px"><button class="btn-ghost" id="bf-cancel">Cancelar</button>
        <button class="btn-primary" id="bf-save">${book ? "Salvar" : "Começar"}</button></div>
    </div>`);
  const $ = (s) => overlay.querySelector(s);
  wireChips($("#bf-unit"), (v) => {
    // Trocar a unidade invalida os números antigos.
    if (v !== unit) { $("#bf-total").value = ""; $("#bf-current").value = ""; $("#bf-total").focus(); }
    unit = v;
  });
  $("#bf-cancel").addEventListener("click", close);
  $("#bf-save").addEventListener("click", () => {
    const title = $("#bf-title").value.trim();
    const total = Math.round(+$("#bf-total").value);
    const current = Math.round(+$("#bf-current").value || 0);
    if (!title) { $("#bf-title").focus(); toast("Informe o título"); return; }
    if (!(total >= 1)) { $("#bf-total").focus(); toast(`Informe o total de ${unitLabel(unit, 2)}`); return; }
    if (current < 0 || current > total || (!book && current === total)) { $("#bf-current").focus(); toast("“Já li” precisa ser menor que o total"); return; }
    const data = { title, author: $("#bf-author").value, unit, total, current };
    (book ? updateBook(uid, book.id, data) : createBook(uid, data, settings)).catch(failed("Erro ao salvar"));
    toast(book ? "Livro atualizado" : "Boa leitura");
    close();
  });
  $("#bf-delete")?.addEventListener("click", async () => {
    if (!await confirmModal("Excluir este livro e o histórico de leitura dele? Os trechos continuam em Frases.", { okLabel: "Excluir", danger: true })) return;
    deleteBook(uid, book.id).catch(failed("Erro ao excluir"));
    toast("Livro excluído");
    close();
  });
}

/* ---------- Quando você lê ---------- */
function openHabit(uid, settings, routines) {
  const { overlay, close } = openModal(`
    <h2 class="modal-title">Quando você lê</h2>
    <label class="field"><span class="field-label">Momento (opcional)</span>
      <input id="hb-cue" type="text" maxlength="40" placeholder="Ex.: depois do café" value="${escapeHtml(settings.cue || "")}" /></label>
    <label class="field"><span class="field-label">Rotina que a leitura marca</span>
      <select id="hb-routine"><option value="">Nenhuma</option>
        ${routines.map((r) => `<option value="${r.id}" ${r.id === settings.routineId ? "selected" : ""}>${escapeHtml(r.name)}</option>`).join("")}
      </select></label>
    <p class="quote-src">Com uma rotina ligada, ela dá lugar ao livro na tela Hoje, e registrar a leitura já a marca.</p>
    <div class="modal-actions"><button class="btn-ghost" id="hb-cancel">Cancelar</button><button class="btn-primary" id="hb-save">Salvar</button></div>`);
  overlay.querySelector("#hb-cancel").addEventListener("click", close);
  overlay.querySelector("#hb-save").addEventListener("click", () => {
    saveReadingSettings(uid, {
      cue: overlay.querySelector("#hb-cue").value.trim(),
      routineId: overlay.querySelector("#hb-routine").value || null,
    }).catch(failed("Erro ao salvar"));
    toast("Ajuste salvo");
    close();
  });
}
