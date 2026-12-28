// modules/deadlines.js
// Tela de Prazos: radar + lista agrupada pelo que fazer
// (Resolver agora / Preparar / Sem pressa).

import { watchDeadlines, createDeadline, updateDeadline, deleteDeadline, resolveDeadline } from "./deadlines-data.js";
import {
  deadlineItems, groupDeadlines, urgency, daysLabel, dateLabel, nextDeadlineDate, warnDate,
  radarPoints, RINGS, RADAR_DAYS, DEADLINE_LEADS, DEFAULT_DEADLINE_LEAD, REPEATS,
} from "./deadlines-logic.js";
import { watchTasks, setTaskDone } from "./tasks-data.js";
import { googleCalendarUrl } from "./events-logic.js";
import { openTaskForm } from "./tasks.js";
import { openModal, toast, confirmModal } from "../lib/ui.js";
import { escapeHtml } from "../lib/util.js";
import { todayKey } from "../lib/dates.js";
import { icons } from "../lib/icons.js";

const GROUPS = [["now", "Resolver agora"], ["prepare", "Preparar"], ["later", "Sem pressa"]];
const keyOf = (i) => `${i.kind}:${i.id}`;

export function renderDeadlines(container, ctx) {
  const { uid } = ctx;
  container.innerHTML = `
    <div class="list-head">
      <p class="list-sub" id="dl-sub">Carregando…</p>
      <button class="btn-add" id="add-dl">${icons.plus}<span>Novo prazo</span></button>
    </div>
    <div id="dl-view"></div>`;
  container.querySelector("#add-dl").addEventListener("click", () => openDeadlineForm(uid));
  const viewEl = container.querySelector("#dl-view");
  const subEl = container.querySelector("#dl-sub");

  const state = { deadlines: null, tasks: null, sel: null };
  function paint() {
    if (state.deadlines === null || state.tasks === null) return;
    renderView(viewEl, subEl, uid, state, paint);
  }
  const u1 = watchDeadlines(uid, (l) => { state.deadlines = l; paint(); });
  const u2 = watchTasks(uid, (l) => { state.tasks = l; paint(); });
  return () => { u1(); u2(); };
}

function renderView(el, subEl, uid, state, paint) {
  const items = deadlineItems(state.deadlines, state.tasks);
  const g = groupDeadlines(items);
  const late = items.filter((i) => i.days < 0).length;
  subEl.textContent = !items.length ? "" : late
    ? `${late} vencido${late > 1 ? "s" : ""} · ${items.length} no total`
    : `${items.length} prazo${items.length > 1 ? "s" : ""}, nenhum vencido`;

  if (!items.length) {
    el.innerHTML = `
      <div class="empty" style="margin-top:36px">
        <strong style="display:block;color:var(--text-soft);font-size:1.05rem;margin-bottom:6px">Nenhum prazo ainda</strong>
        Passaporte, CNH, seguro, exames, garantias, assinaturas. O que vence continua aqui até você resolver.
      </div>`;
    return;
  }
  const sel = items.find((i) => keyOf(i) === state.sel) || items[0];

  el.innerHTML = radarHtml(items, sel) + focusCard(sel) + GROUPS.map(([k, label]) => g[k].length
    ? `<div class="section-title">${label}</div><div class="dl-list">${g[k].map((i) => rowHtml(i, sel)).join("")}</div>` : "").join("");

  el.querySelectorAll("[data-dl]").forEach((b) => b.addEventListener("click", () => {
    state.sel = b.dataset.dl;
    paint();
    // Vindo da lista, o cartão de ações pode estar fora da tela.
    if (b.classList.contains("dl-row")) el.querySelector(".dl-card").scrollIntoView({ block: "center", behavior: "smooth" });
  }));
  el.querySelector("#dl-do").addEventListener("click", () => act(uid, sel));
  el.querySelector("#dl-edit").addEventListener("click", () =>
    sel.kind === "task" ? openTaskForm(uid, sel.src) : openDeadlineForm(uid, sel.src));
}

function radarHtml(items, sel) {
  const C = 170, R = 150;
  const rings = [...RINGS].reverse().map(([, r]) => `<circle cx="${C}" cy="${C}" r="${R * r}" class="rd-ring"/>`).join("");
  const labels = RINGS.map(([, r, t]) => `<text x="${C}" y="${C + R * r + 13}" class="rd-label">${t}</text>`).join("");
  const dots = radarPoints(items, R).map((p) => `
    <button class="rd-dot u-${urgency(p.item.days)} ${keyOf(p.item) === keyOf(sel) ? "sel" : ""}" data-dl="${keyOf(p.item)}"
      style="left:${(((C + p.x) / 340) * 100).toFixed(2)}%;top:${(((C + p.y) / 340) * 100).toFixed(2)}%"
      aria-label="${escapeHtml(p.item.title)}, ${daysLabel(p.item.days)}"><span></span></button>`).join("");
  const far = items.filter((i) => i.days > RADAR_DAYS).length;
  return `
    <div class="radar"><svg viewBox="0 0 340 340" aria-hidden="true">${rings}<circle cx="${C}" cy="${C}" r="4" class="rd-me"/>${labels}</svg>${dots}</div>
    ${far ? `<p class="rd-far">${far} ${far > 1 ? "prazos" : "prazo"} além de 6 meses, só na lista</p>` : ""}`;
}

function focusCard(i) {
  const d = i.src;
  const info = [`vence${i.days < 0 ? "u" : ""} ${dateLabel(i.date)}`];
  if (i.kind === "task") info.push("tarefa");
  else if (d.repeat !== "none") info.push(d.repeat === "year" ? "todo ano" : "todo mês");
  return `
    <div class="dl-card" aria-live="polite">
      <div class="dl-card-top"><h2>${escapeHtml(i.title)}</h2><span class="dl-days u-${urgency(i.days)}">${daysLabel(i.days)}</span></div>
      ${i.step ? `<p class="dl-step">${escapeHtml(i.step)}</p>` : ""}
      <p class="dl-info">${info.join(" · ")}</p>
      ${d.notes ? `<p class="dl-info">${escapeHtml(d.notes)}</p>` : ""}
      <div class="dl-actions">
        <button class="btn-primary" id="dl-do">${i.kind === "task" ? "Concluir" : "Resolvi"}</button>
        <button class="btn-ghost" id="dl-edit">Editar</button>
      </div>
    </div>`;
}

function rowHtml(i, sel) {
  const u = urgency(i.days);
  return `
    <button class="dl-row ${keyOf(i) === keyOf(sel) ? "sel" : ""}" data-dl="${keyOf(i)}">
      <span class="dl-dot u-${u}"></span>
      <span class="dl-main"><span class="dl-title">${escapeHtml(i.title)}</span>${i.step ? `<span class="dl-sub">${escapeHtml(i.step)}</span>` : ""}</span>
      <span class="dl-days u-${u}">${daysLabel(i.days)}</span>
    </button>`;
}

function act(uid, i) {
  if (i.kind === "task") {
    setTaskDone(uid, i.id, true, i.title).catch((err) => { console.error(err); toast("Erro ao concluir"); });
    toast("Concluída ✓");
    return;
  }
  openResolve(uid, i.src);
}

// Ao resolver, pergunta o próximo vencimento. Se o prazo repete, já vem
// preenchido; se não, em branco encerra o prazo.
function openResolve(uid, d) {
  const next = nextDeadlineDate(d.date, d.repeat);
  const { close, overlay } = openModal(`
    <h2 class="modal-title" style="margin-bottom:4px">${escapeHtml(d.title)}</h2>
    <p class="snz-what">${next ? "Confira o próximo vencimento." : "Se houver um próximo vencimento, já deixe marcado. Em branco, o prazo é encerrado."}</p>
    <div class="field">
      <label class="field-label" for="rs-next">Próximo vencimento</label>
      <input id="rs-next" type="date" value="${next || ""}" />
    </div>
    <div class="modal-actions">
      <span></span>
      <div style="display:flex;gap:8px">
        <button class="btn-ghost" id="rs-cancel">Cancelar</button>
        <button class="btn-primary" id="rs-ok">Resolvido</button>
      </div>
    </div>`);
  overlay.querySelector("#rs-cancel").addEventListener("click", close);
  overlay.querySelector("#rs-ok").addEventListener("click", () => {
    const v = overlay.querySelector("#rs-next").value || null;
    if (v && v <= todayKey()) { toast("O próximo vencimento precisa ser depois de hoje"); return; }
    resolveDeadline(uid, d, v).catch((err) => { console.error(err); toast("Erro ao salvar"); });
    close();
    toast(v ? `Resolvido. Volto a avisar em ${dateLabel(warnDate(v, d.leadDays))}` : "Prazo resolvido ✓");
  });
}

// ---- Formulário ----
export function openDeadlineForm(uid, d = null) {
  const editing = !!d;
  let lead = d?.leadDays ?? DEFAULT_DEADLINE_LEAD;
  let repeat = d?.repeat ?? "none";
  const { close, overlay } = openModal(`
    <h2 class="modal-title">${editing ? "Editar prazo" : "Novo prazo"}</h2>
    <label class="field"><span class="field-label">O que vence?</span>
      <input id="d-title" type="text" placeholder="Ex.: Passaporte" value="${escapeHtml(d?.title || "")}" /></label>
    <label class="field"><span class="field-label">Vence em</span>
      <input id="d-date" type="date" value="${d?.date || ""}" /></label>
    <label class="field"><span class="field-label">Próximo passo (opcional)</span>
      <input id="d-step" type="text" placeholder="Ex.: Agendar a renovação" value="${escapeHtml(d?.step || "")}" /></label>
    ${chipField("d-lead", "Começar a avisar", DEADLINE_LEADS, lead)}
    ${chipField("d-repeat", "Repete", REPEATS, repeat)}
    <label class="field"><span class="field-label">Observação (opcional)</span>
      <textarea id="d-notes" rows="2" style="resize:none">${escapeHtml(d?.notes || "")}</textarea></label>
    ${editing ? `
      <div class="dl-gcal">
        <a class="link-btn" id="d-gwarn" target="_blank" rel="noopener">${icons.hoje} Pôr o aviso no Google Agenda</a>
        <a class="link-btn" id="d-gdue" target="_blank" rel="noopener">${icons.hoje} Pôr o vencimento no Google Agenda</a>
      </div>` : ""}
    <div class="modal-actions">
      ${editing ? '<button class="btn-ghost" id="d-delete">Excluir</button>' : "<span></span>"}
      <div style="display:flex;gap:8px">
        <button class="btn-ghost" id="d-cancel">Cancelar</button>
        <button class="btn-primary" id="d-save">${editing ? "Salvar" : "Criar"}</button>
      </div>
    </div>`);
  const $ = (s) => overlay.querySelector(s);
  wireChips($("#d-lead"), (v) => { lead = +v; });
  wireChips($("#d-repeat"), (v) => { repeat = v; });

  function collect() {
    const title = $("#d-title").value.trim();
    const date = $("#d-date").value;
    if (!title) { $("#d-title").focus(); toast("Diga o que vence"); return null; }
    if (!date) { toast("Escolha o dia do vencimento"); return null; }
    return { title, date, step: $("#d-step").value, leadDays: lead, repeat, notes: $("#d-notes").value };
  }

  if (editing) {
    // Os links refletem o formulário no momento do toque.
    const link = (el, build) => {
      const set = (v) => { el.href = googleCalendarUrl({ kind: "once", ...build(v) }); };
      set(d);
      el.addEventListener("click", (e) => { const v = collect(); if (v) set(v); else e.preventDefault(); });
    };
    link($("#d-gwarn"), (v) => ({
      title: `${v.step || "Preparar"}: ${v.title}`, date: warnDate(v.date, v.leadDays),
      notes: `Vence em ${dateLabel(v.date)}.`,
    }));
    link($("#d-gdue"), (v) => ({ title: `Vence: ${v.title}`, date: v.date, notes: v.notes }));
    $("#d-delete").addEventListener("click", async () => {
      const ok = await confirmModal(`Excluir “${escapeHtml(d.title)}”?`, { okLabel: "Excluir", danger: true });
      if (!ok) return;
      deleteDeadline(uid, d.id).catch((err) => { console.error(err); toast("Erro ao excluir"); });
      toast("Prazo excluído");
      close();
    });
  }
  $("#d-cancel").addEventListener("click", close);
  $("#d-save").addEventListener("click", () => {
    const v = collect();
    if (!v) return;
    (editing ? updateDeadline(uid, d.id, v) : createDeadline(uid, v))
      .catch((err) => { console.error(err); toast("Erro ao salvar"); });
    toast(editing ? "Prazo atualizado" : "Prazo criado");
    close();
  });
}

// Grupo de opções em chips (também usado pela captura).
export function chipField(id, label, options, value) {
  return `
    <div class="field"><span class="field-label" id="${id}-l">${label}</span>
      <div class="chip-row" id="${id}" role="group" aria-labelledby="${id}-l">
        ${options.map(([v, t]) => `<button type="button" class="chip ${v === value ? "sel" : ""}" aria-pressed="${v === value}" data-v="${v ?? ""}">${t}</button>`).join("")}
      </div></div>`;
}
export function wireChips(row, onPick) {
  row.addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    row.querySelectorAll(".chip").forEach((c) => {
      c.classList.toggle("sel", c === b);
      c.setAttribute("aria-pressed", String(c === b));
    });
    onPick(b.dataset.v);
  });
}
