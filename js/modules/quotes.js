// modules/quotes.js
// Frases: lista, formulário, explicação e inclusão de várias de uma vez
// (pedido pronto para uma IA → colar a resposta → conferir → adicionar).

import {
  watchQuotes, createQuote, updateQuote, deleteQuote, setQuoteActive, importQuotes,
} from "./quotes-data.js";
import { searchUrl, unseenCount, aiPrompt, parseQuotes, splitNew, quoteKey } from "./quotes-logic.js";
import { chipField, wireChips } from "./deadlines.js";
import { openModal, toast, confirmModal } from "../lib/ui.js";
import { escapeHtml } from "../lib/util.js";
import { todayKey, shortDate } from "../lib/dates.js";
import { icons } from "../lib/icons.js";

const failed = (msg) => (err) => { console.error(err); toast(msg); };

let openImportNext = false; // o lembrete de Hoje abre a tela já em "Várias"
export function askImportOnOpen() { openImportNext = true; }

export function renderQuotes(container, ctx) {
  const { uid } = ctx;
  container.innerHTML = `
    <div class="list-head">
      <p class="list-sub" id="qt-sub">Carregando…</p>
      <div class="list-head-actions">
        <button class="btn-add btn-add-ghost" id="qt-many">Várias</button>
        <button class="btn-add" id="qt-new">${icons.plus}<span>Nova</span></button>
      </div>
    </div>
    <input class="qt-filter" id="qt-filter" type="search" placeholder="Filtrar por texto, autor ou obra" aria-label="Filtrar frases" hidden />
    <div id="qt-list"></div>`;
  const $ = (s) => container.querySelector(s);
  let quotes = null;

  function paint() {
    if (quotes === null) return;
    const today = todayKey();
    const unseen = unseenCount(quotes);
    $("#qt-sub").textContent = quotes.length
      ? `${quotes.length} ${quotes.length === 1 ? "frase" : "frases"} · ${unseen} ${unseen === 1 ? "inédita" : "inéditas"}` : "";
    $("#qt-filter").hidden = quotes.length < 8;
    if (!quotes.length) {
      $("#qt-list").innerHTML = `
        <div class="empty" style="margin-top:36px">
          <strong style="display:block;color:var(--text-soft);font-size:1.05rem;margin-bottom:6px">Nenhuma frase ainda</strong>
          Adicione uma em “Nova” ou muitas de uma vez em “Várias”. Elas ficam só na sua conta.
        </div>`;
      return;
    }
    const f = quoteKey($("#qt-filter").value);
    const rank = (q) => (q.active === false ? 3 : q.lastShown === today ? 0 : q.lastShown ? 2 : 1);
    const list = quotes
      .filter((q) => !f || quoteKey(`${q.text} ${q.by} ${q.src}`).includes(f))
      .sort((a, b) => rank(a) - rank(b) || (b.lastShown || "").localeCompare(a.lastShown || "") || a.order - b.order);
    $("#qt-list").innerHTML = list.length ? list.map((q) => `
      <button class="qt-row ${q.active === false ? "is-off" : ""}" data-id="${q.id}">
        <span class="qt-text">${escapeHtml(q.text)}</span>
        <span class="qt-meta"><span>${escapeHtml([q.by, q.src].filter(Boolean).join(", ") || "Sem autor")}</span>
          <span>${q.active === false ? "pausada" : q.lastShown === today ? "hoje" : q.lastShown ? shortDate(q.lastShown) : "inédita"}</span></span>
      </button>`).join("") : `<p class="dash-empty">Nenhuma frase com esse filtro.</p>`;
  }

  $("#qt-new").addEventListener("click", () => openQuoteForm(uid, null, quotes || []));
  $("#qt-many").addEventListener("click", () => openImport(uid, () => quotes || []));
  $("#qt-filter").addEventListener("input", paint);
  $("#qt-list").addEventListener("click", (e) => {
    const row = e.target.closest("[data-id]");
    if (row) openQuoteForm(uid, quotes.find((q) => q.id === row.dataset.id), quotes);
  });
  if (openImportNext) { openImportNext = false; openImport(uid, () => quotes || []); }
  return watchQuotes(uid, (list) => { quotes = list; paint(); });
}

/* ---------- Explicação (toque na frase do horizonte) ---------- */
export function openQuote(uid, q) {
  const part = (title, text) => (text ? `<h3 class="quote-h">${title}</h3><p>${escapeHtml(text)}</p>` : "");
  const { overlay, close } = openModal(`
    <h2 class="modal-title quote-title">“${escapeHtml(q.text)}”</h2>
    <p class="quote-src">${escapeHtml([q.by, q.src].filter(Boolean).join(", "))}</p>
    ${part("O que quer dizer", q.mean)}${part("Experimente hoje", q.practice)}${part("Para pensar à noite", q.ask)}
    <a class="link-btn quote-link" href="${escapeHtml(searchUrl(q))}" target="_blank" rel="noopener">${icons.search} Pesquisar no Google</a>
    <div class="modal-actions">
      <button class="btn-ghost" id="quote-edit">Editar</button>
      <button class="btn-primary" id="quote-close">Fechar</button>
    </div>`);
  overlay.querySelector("#quote-close").addEventListener("click", close);
  overlay.querySelector("#quote-edit").addEventListener("click", () => { close(); openQuoteForm(uid, q); });
}

/* ---------- Uma frase ---------- */
export function openQuoteForm(uid, q = null, existing = []) {
  const area = (id, label, value, ph = "") => `
    <label class="field"><span class="field-label">${label}</span>
      <textarea id="${id}" rows="2" placeholder="${ph}">${escapeHtml(value || "")}</textarea></label>`;
  const { overlay, close } = openModal(`
    <h2 class="modal-title">${q ? "Editar frase" : "Nova frase"}</h2>
    ${area("q-text", "Frase", q?.text)}
    <div class="field e-row2">
      <label><span class="field-label">Autor (opcional)</span><input id="q-by" type="text" value="${escapeHtml(q?.by || "")}" /></label>
      <label><span class="field-label">Obra (opcional)</span><input id="q-src" type="text" value="${escapeHtml(q?.src || "")}" /></label>
    </div>
    <details class="qt-more" ${q && (q.mean || q.practice || q.ask) ? "open" : ""}>
      <summary>Explicação, prática e pergunta</summary>
      ${area("q-mean", "O que quer dizer", q?.mean)}
      ${area("q-practice", "Experimente hoje", q?.practice)}
      ${area("q-ask", "Para pensar à noite", q?.ask)}
    </details>
    ${q ? `<button class="link-btn quote-link" id="q-pause">${q.active === false ? "Voltar a mostrar" : "Pausar esta frase"}</button>` : ""}
    <div class="modal-actions">
      ${q ? '<button class="btn-ghost" id="q-delete">Excluir</button>' : "<span></span>"}
      <div style="display:flex;gap:8px">
        <button class="btn-ghost" id="q-cancel">Cancelar</button>
        <button class="btn-primary" id="q-save">${q ? "Salvar" : "Adicionar"}</button>
      </div>
    </div>`);
  const $ = (s) => overlay.querySelector(s);
  $("#q-cancel").addEventListener("click", close);
  $("#q-save").addEventListener("click", () => {
    const data = Object.fromEntries(["text", "by", "src", "mean", "practice", "ask"].map((k) => [k, $(`#q-${k}`).value.trim()]));
    if (!data.text) { $("#q-text").focus(); toast("Escreva a frase"); return; }
    if (!q && existing.some((x) => quoteKey(x.text) === quoteKey(data.text))) { toast("Você já tem essa frase"); return; }
    (q ? updateQuote(uid, q.id, data) : createQuote(uid, data)).catch(failed("Erro ao salvar"));
    toast(q ? "Frase atualizada" : "Frase guardada");
    close();
  });
  $("#q-pause")?.addEventListener("click", () => {
    const on = q.active === false;
    setQuoteActive(uid, q.id, on).catch(failed("Erro ao salvar"));
    toast(on ? "Ela volta ao rodízio" : "Frase pausada");
    close();
  });
  $("#q-delete")?.addEventListener("click", async () => {
    if (!await confirmModal("Excluir esta frase?", { okLabel: "Excluir", danger: true })) return;
    deleteQuote(uid, q.id).catch(failed("Erro ao excluir"));
    toast("Frase excluída");
    close();
  });
}

/* ---------- Várias de uma vez ---------- */
function openImport(uid, getExisting) {
  let count = 20;
  const { overlay, close } = openModal(`
    <h2 class="modal-title">Adicionar várias frases</h2>
    <h3 class="quote-h">1. Peça a uma IA</h3>
    <label class="field"><span class="field-label">Tema (opcional)</span>
      <input id="im-theme" type="text" placeholder="Ex.: disciplina, paciência, leitura" /></label>
    ${chipField("im-count", "Quantas", [[10, "10"], [20, "20"], [40, "40"]], count)}
    <button class="btn-add" id="im-copy">Copiar pedido</button>
    <h3 class="quote-h">2. Traga a resposta</h3>
    <label class="field" style="margin-bottom:10px"><span class="field-label">Cole aqui a resposta inteira</span>
      <textarea id="im-text" rows="4"></textarea></label>
    <div class="im-row">
      <button class="btn-add" id="im-paste">Colar</button>
      <label class="btn-add im-file"><input id="im-file" type="file" accept=".json,.txt,application/json,text/plain" />Escolher arquivo</label>
    </div>
    <div class="modal-actions">
      <button class="btn-ghost" id="im-cancel">Cancelar</button>
      <button class="btn-primary" id="im-next">Conferir</button>
    </div>`);
  const $ = (s) => overlay.querySelector(s);
  wireChips($("#im-count"), (v) => { count = +v; });
  $("#im-cancel").addEventListener("click", close);

  $("#im-copy").addEventListener("click", async () => {
    const text = aiPrompt($("#im-theme").value, count);
    try {
      await navigator.clipboard.writeText(text);
      toast("Pedido copiado. Cole na IA de sua preferência");
    } catch {
      // Sem permissão para copiar: mostra o texto já selecionado.
      const m = openModal(`<h2 class="modal-title">Copie o pedido</h2>
        <textarea id="im-manual" rows="10" readonly>${escapeHtml(text)}</textarea>
        <div class="modal-actions"><span></span><button class="btn-primary" id="im-manual-ok">Fechar</button></div>`);
      m.overlay.querySelector("#im-manual").select();
      m.overlay.querySelector("#im-manual-ok").addEventListener("click", m.close);
    }
  });
  $("#im-paste").addEventListener("click", async () => {
    try { $("#im-text").value = await navigator.clipboard.readText(); next(); }
    catch { $("#im-text").focus(); toast("Segure no campo e escolha Colar"); }
  });
  $("#im-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    $("#im-text").value = await file.text();
    next();
  });
  $("#im-next").addEventListener("click", next);

  function next() {
    const parsed = parseQuotes($("#im-text").value);
    if (!parsed.length) { toast("Não encontrei frases nesse texto"); return; }
    const { fresh, repeated } = splitNew(parsed, getExisting());
    if (!fresh.length) { toast("Você já tem todas essas frases"); return; }
    openPreview(uid, fresh, repeated, close);
  }
}

function openPreview(uid, list, repeated, onDone) {
  const { overlay, close } = openModal(`
    <h2 class="modal-title">Confira antes de adicionar</h2>
    <p class="quote-src">IA às vezes inventa citação ou troca o autor. Na dúvida, toque em “conferir” ou desmarque.${repeated ? ` ${repeated === 1 ? "1 repetida ficou" : `${repeated} repetidas ficaram`} de fora.` : ""}</p>
    <div class="im-list">${list.map((q, i) => `
      <div class="im-item">
        <label><input type="checkbox" data-i="${i}" checked />
          <span><strong>${escapeHtml(q.text)}</strong><small>${escapeHtml([q.by, q.src].filter(Boolean).join(", ") || "Sem autor")}</small></span></label>
        <a class="link-btn" href="${escapeHtml(searchUrl(q))}" target="_blank" rel="noopener">conferir</a>
      </div>`).join("")}</div>
    <div class="modal-actions">
      <button class="btn-ghost" id="pv-back">Voltar</button>
      <button class="btn-primary" id="pv-ok"></button>
    </div>`);
  const ok = overlay.querySelector("#pv-ok");
  const picked = () => [...overlay.querySelectorAll("[data-i]")].filter((c) => c.checked).map((c) => list[+c.dataset.i]);
  const label = () => { const n = picked().length; ok.textContent = `Adicionar ${n}`; ok.disabled = !n; };
  overlay.querySelector(".im-list").addEventListener("change", label);
  label();
  overlay.querySelector("#pv-back").addEventListener("click", close);
  ok.addEventListener("click", () => {
    const chosen = picked();
    importQuotes(uid, chosen).catch(failed("Erro ao adicionar"));
    toast(chosen.length === 1 ? "1 frase adicionada" : `${chosen.length} frases adicionadas`);
    close();
    onDone();
  });
}
