// modules/events.js
// Tela de Datas: compromissos únicos e datas anuais (aniversários etc.).
// Sem checkbox: datas aparecem quando estão perto e somem quando passam.

import { watchEvents, createEvent, updateEvent, deleteEvent } from "./events-data.js";
import {
  groupEvents, yearsLabel, leadLabel, leadOf, googleCalendarUrl,
  DEFAULT_LEAD, LEAD_OPTIONS,
} from "./events-logic.js";
import { openModal, toast, confirmModal } from "../lib/ui.js";
import { escapeHtml } from "../lib/util.js";
import { todayKey, fromDayKey, formatHeaderDate, relativeDayLabel } from "../lib/dates.js";
import { icons } from "../lib/icons.js";

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

let showPast = false;

export function renderEvents(container, ctx) {
  const { uid } = ctx;
  container.innerHTML = `
    <div class="list-head">
      <p class="list-sub" id="ev-sub">Carregando…</p>
      <button class="btn-add" id="add-ev">${icons.plus}<span>Nova data</span></button>
    </div>
    <div id="ev-list"></div>
  `;
  document.getElementById("add-ev").addEventListener("click", () => openEventForm(uid));
  const listEl = document.getElementById("ev-list");
  const subEl = document.getElementById("ev-sub");

  let events = null;
  function paint() {
    if (events === null) return;
    renderList(listEl, subEl, uid, events);
  }
  const unsub = watchEvents(uid, (list) => { events = list; paint(); });
  return () => unsub();
}

function renderList(listEl, subEl, uid, events) {
  const today = todayKey();
  const g = groupEvents(events, today);
  const upcomingCount = g.today.length + g.soon.length + g.later.length;
  subEl.textContent = upcomingCount
    ? `${g.today.length ? `${g.today.length} hoje · ` : ""}${g.soon.length} nos próximos 30 dias`
    : "";

  if (!events.length) {
    listEl.innerHTML = `
      <div class="empty" style="margin-top:36px">
        <strong style="display:block;color:var(--text-soft);font-size:1.05rem;margin-bottom:6px">Nenhuma data ainda</strong>
        Compromissos (consulta, reunião) e datas que se repetem todo ano (aniversários, renovações).
      </div>`;
    return;
  }

  const section = (title, items) => items.length
    ? `<div class="section-title">${title}</div>` + items.map((x) => eventRow(x, today)).join("")
    : "";

  let html = section("Hoje", g.today) + section("Próximos 30 dias", g.soon) + section("Mais adiante", g.later);
  if (g.past.length) {
    html += `
      <div class="done-head">
        <button class="done-toggle" id="ev-past-toggle">
          <span class="done-chevron ${showPast ? "open" : ""}">${icons.chevronDown}</span>
          Já passaram (${g.past.length})
        </button>
      </div>`;
    if (showPast) html += g.past.map((x) => eventRow(x, today)).join("");
  }
  listEl.innerHTML = html;

  document.getElementById("ev-past-toggle")?.addEventListener("click", () => {
    showPast = !showPast;
    renderList(listEl, subEl, uid, events);
  });
  listEl.querySelectorAll(".ev-row").forEach((row) => {
    const ev = events.find((e) => e.id === row.dataset.id);
    row.addEventListener("click", () => openEventForm(uid, ev));
  });
}

// Linha de data, reaproveitada pela tela Hoje.
export function eventRow({ ev, date, days }, today = todayKey(), { compact = false } = {}) {
  const icon = ev.kind === "yearly" && ev.isBirthday ? "🎂" : ev.kind === "yearly" ? "🔁" : "📅";
  const when = [];
  if (date) {
    if (!compact) when.push(formatHeaderDate(fromDayKey(date)));
    if (ev.kind === "once" && ev.time) when.push(ev.time);
    if (!compact && days > 0) when.push(relativeDayLabel(date, today));
  } else if (ev.date) {
    when.push(formatHeaderDate(fromDayKey(ev.date)));
  }
  const years = yearsLabel(ev, date);
  if (years) when.push(years);
  if (ev.place) when.push(escapeHtml(ev.place));
  return `
    <div class="ev-row ${days === 0 ? "is-today" : ""} ${date ? "" : "is-past"}" data-id="${ev.id}" data-kind="event">
      <span class="ev-icon">${icon}</span>
      <div class="ev-main">
        <div class="ev-title">${escapeHtml(ev.title)}</div>
        ${when.length ? `<div class="ev-meta">${when.join(" · ")}</div>` : ""}
      </div>
    </div>`;
}

// ---- Formulário de criação / edição ----
// preset: valores iniciais para uma data nova (ex.: vindos da captura).
export function openEventForm(uid, ev = null, preset = {}) {
  const editing = !!ev;
  const init = ev || {
    kind: "once", title: "", date: todayKey(), time: "", place: "", notes: "",
    month: null, day: null, year: null, isBirthday: false, ...preset,
  };
  let kind = init.kind;
  let lead = Number.isFinite(init.leadDays) ? init.leadDays : DEFAULT_LEAD[kind];
  let leadTouched = editing;
  let isBirthday = !!init.isBirthday;
  const now = fromDayKey(todayKey());

  const { close, overlay } = openModal(`
    <h2 class="modal-title">${editing ? "Editar data" : "Nova data"}</h2>

    <div class="chip-row" id="e-kind" style="margin-bottom:14px">
      <button type="button" class="chip ${kind === "once" ? "sel" : ""}" data-k="once">Compromisso</button>
      <button type="button" class="chip ${kind === "yearly" ? "sel" : ""}" data-k="yearly">Todo ano</button>
    </div>

    <label class="field">
      <span class="field-label">Título</span>
      <input id="e-title" type="text" placeholder="Ex.: Dentista · Aniversário do Mauro" value="${escapeHtml(init.title || "")}" />
    </label>

    <div id="e-once">
      <div class="field e-row2">
        <label><span class="field-label">Data</span>
          <input id="e-date" type="date" value="${init.date || todayKey()}" /></label>
        <label><span class="field-label">Hora (opcional)</span>
          <input id="e-time" type="time" value="${init.time || ""}" /></label>
      </div>
      <label class="field">
        <span class="field-label">Local (opcional)</span>
        <input id="e-place" type="text" value="${escapeHtml(init.place || "")}" />
      </label>
    </div>

    <div id="e-yearly">
      <div class="field e-row3">
        <label><span class="field-label">Dia</span>
          <input id="e-day" type="number" min="1" max="31" inputmode="numeric" value="${init.day || now.getDate()}" /></label>
        <label><span class="field-label">Mês</span>
          <select id="e-month">${MONTH_NAMES.map((m, i) =>
            `<option value="${i + 1}" ${(init.month || now.getMonth() + 1) === i + 1 ? "selected" : ""}>${m}</option>`).join("")}
          </select></label>
        <label><span class="field-label">Ano</span>
          <input id="e-year" type="number" min="1900" max="2100" inputmode="numeric" placeholder="opcional" value="${init.year || ""}" /></label>
      </div>
      <div class="chip-row" style="margin:-6px 0 16px">
        <button type="button" class="chip ${isBirthday ? "sel" : ""}" id="e-bday">🎂 É aniversário</button>
      </div>
      <p class="freq-preview" id="e-year-hint" style="margin:-8px 0 14px"></p>
    </div>

    <div class="field">
      <span class="field-label">Mostrar em “Próximos dias”</span>
      <div class="chip-row" id="e-lead">
        ${LEAD_OPTIONS.map((n) => `<button type="button" class="chip ${n === lead ? "sel" : ""}" data-n="${n}">${leadLabel(n)}</button>`).join("")}
      </div>
    </div>

    <label class="field">
      <span class="field-label">Observação (opcional)</span>
      <textarea id="e-notes" rows="2" style="resize:none">${escapeHtml(init.notes || "")}</textarea>
    </label>

    ${editing ? `<a class="link-btn" id="e-gcal" target="_blank" rel="noopener">${icons.hoje} Adicionar ao Google Agenda</a>` : ""}

    <div class="modal-actions">
      ${editing ? '<button class="btn-ghost" id="e-delete">Excluir</button>' : "<span></span>"}
      <div style="display:flex;gap:8px">
        <button class="btn-ghost" id="e-cancel">Cancelar</button>
        <button class="btn-primary" id="e-save">${editing ? "Salvar" : "Criar"}</button>
      </div>
    </div>
  `);

  const $ = (sel) => overlay.querySelector(sel);
  const onceEl = $("#e-once");
  const yearlyEl = $("#e-yearly");
  const yearHint = $("#e-year-hint");

  function syncKind() {
    onceEl.style.display = kind === "once" ? "" : "none";
    yearlyEl.style.display = kind === "yearly" ? "" : "none";
    yearHint.textContent = isBirthday
      ? "Com o ano de nascimento, mostra a idade que a pessoa vai fazer."
      : "Com o ano, mostra há quantos anos (casamento, empresa…).";
  }
  function setLead(n) {
    lead = n;
    overlay.querySelectorAll("#e-lead .chip").forEach((c) => c.classList.toggle("sel", +c.dataset.n === n));
  }
  syncKind();

  $("#e-kind").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    kind = b.dataset.k;
    overlay.querySelectorAll("#e-kind .chip").forEach((c) => c.classList.toggle("sel", c === b));
    if (!leadTouched) setLead(DEFAULT_LEAD[kind]);
    syncKind();
  });
  $("#e-bday").addEventListener("click", (e) => {
    isBirthday = !isBirthday;
    e.currentTarget.classList.toggle("sel", isBirthday);
    syncKind();
  });
  $("#e-lead").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    leadTouched = true;
    setLead(+b.dataset.n);
  });

  function collect() {
    const title = $("#e-title").value.trim();
    if (!title) { $("#e-title").focus(); toast("Dê um título"); return null; }
    const data = { kind, title, notes: $("#e-notes").value, leadDays: lead };
    if (kind === "once") {
      data.date = $("#e-date").value;
      if (!data.date) { toast("Escolha a data"); return null; }
      data.time = $("#e-time").value || null;
      data.place = $("#e-place").value;
    } else {
      const day = parseInt($("#e-day").value, 10);
      const month = parseInt($("#e-month").value, 10);
      const maxDay = new Date(2024, month, 0).getDate(); // 2024: aceita 29/02
      if (!(day >= 1 && day <= maxDay)) { toast("Dia inválido para esse mês"); return null; }
      const yearRaw = $("#e-year").value.trim();
      const year = yearRaw ? parseInt(yearRaw, 10) : null;
      if (yearRaw && !(year >= 1900 && year <= 2100)) { toast("Ano inválido"); return null; }
      Object.assign(data, { day, month, year, isBirthday });
    }
    return data;
  }

  // Link do Google Agenda reflete o formulário atual no momento do clique.
  const gcal = $("#e-gcal");
  if (gcal) {
    gcal.href = googleCalendarUrl(ev);
    gcal.addEventListener("click", () => {
      const data = collect();
      if (data) gcal.href = googleCalendarUrl(data);
    });
  }

  $("#e-cancel").addEventListener("click", close);
  $("#e-save").addEventListener("click", async () => {
    const data = collect();
    if (!data) return;
    try {
      if (editing) { await updateEvent(uid, ev.id, data); toast("Data atualizada"); }
      else { await createEvent(uid, data); toast("Data criada"); }
      close();
    } catch (err) { console.error(err); toast("Erro ao salvar"); }
  });

  if (editing) {
    $("#e-delete").addEventListener("click", async () => {
      const ok = await confirmModal(`Excluir “${escapeHtml(ev.title)}”?`, { okLabel: "Excluir", danger: true });
      if (!ok) return;
      try { await deleteEvent(uid, ev.id); toast("Data excluída"); close(); }
      catch (err) { console.error(err); toast("Erro ao excluir"); }
    });
  }
  $("#e-title").focus();
}
