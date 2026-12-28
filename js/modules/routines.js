// modules/routines.js
// Tela de Rotinas. Renderiza a lista em tempo real, com status calculado,
// marcação inline, e formulário de criação/edição. Exporta renderRoutines
// para o roteador.

import {
  watchRoutines, createRoutine, updateRoutine, archiveRoutine,
  markRoutineDone, undoRoutineDone, loadEntries, hasEntryOn, postponeRoutine,
  rescheduleRoutines,
} from "./routines-data.js";
import {
  routineStatus, dailyStreak, frequencyLabel, statusLabel, compareRoutines,
  intervalDays, planRestart,
} from "./routines-logic.js";
import { openModal, toast, confirmModal } from "../lib/ui.js";
import { escapeHtml } from "../lib/util.js";
import { todayKey, relativeDayLabel, addDays, fromDayKey, formatHeaderDate } from "../lib/dates.js";
import { icons } from "../lib/icons.js";
import { listActiveProjects, watchProjects } from "./projects-data.js";

const COLORS = ["#5a9bd4", "#4fb286", "#f0a830", "#e0604d", "#9b87d4", "#d47fa6"];

// ---- Render principal (registrado no roteador) ----
export function renderRoutines(container, ctx) {
  const { uid } = ctx;

  container.innerHTML = `
    <div class="list-head">
      <p class="list-sub" id="routines-sub">Carregando…</p>
      <div class="list-head-actions">
        <button class="btn-add btn-add-ghost" id="reorg-routines" style="display:none">Reorganizar</button>
        <button class="btn-add" id="add-routine">${icons.plus}<span>Nova rotina</span></button>
      </div>
    </div>
    <div id="routines-list"></div>
  `;

  document.getElementById("add-routine").addEventListener("click", () =>
    openRoutineForm(uid)
  );

  const listEl = document.getElementById("routines-list");
  const subEl = document.getElementById("routines-sub");
  const reorgBtn = document.getElementById("reorg-routines");
  reorgBtn.addEventListener("click", () => {
    const today = todayKey();
    openReorganize(uid, pendingRoutines(state.routines || [], today), today);
  });

  // Estado: rotinas + mapa de projetos (para o selo de projeto na linha).
  const state = { routines: null, projectMap: {} };
  function paint() {
    if (state.routines === null) return;
    const today = todayKey();
    const routines = state.routines;
    routines.forEach((r) => { r._status = routineStatus(r.frequency, r.lastDoneDate, today, r.dueOverride); });
    routines.sort(compareRoutines);
    renderList(listEl, subEl, uid, routines, today, state.projectMap);
    reorgBtn.style.display = pendingRoutines(routines, today).length >= 2 ? "" : "none";
  }

  const unsub = watchRoutines(uid, (routines) => { state.routines = routines; paint(); });
  const unsubP = watchProjects(uid, (projects) => {
    const map = {};
    projects.forEach((p) => { map[p.id] = { name: p.name, color: p.color }; });
    state.projectMap = map;
    paint();
  });

  return () => { unsub(); unsubP(); };
}

function renderList(listEl, subEl, uid, routines, today, projectMap = {}) {
  if (routines.length === 0) {
    subEl.textContent = "";
    listEl.innerHTML = `
      <div class="empty" style="margin-top:36px">
        <strong style="display:block;color:var(--text-soft);font-size:1.05rem;margin-bottom:6px">Nenhuma rotina ainda</strong>
        Crie sua primeira rotina recorrente — barba, limpeza, revisão do carro, o que se repete na sua vida.
      </div>`;
    return;
  }

  // Três seções: o que fazer, o que já foi feito hoje, o que vem depois.
  const doneToday = routines.filter((r) => r.lastDoneDate === today);
  const pending = routines
    .filter((r) => r.lastDoneDate !== today && r._status.state !== "upcoming")
    // Hábitos frequentes primeiro: importam mais hoje que uma rotina mensal.
    .sort((a, b) =>
      intervalDays(a.frequency) - intervalDays(b.frequency) ||
      (a.name || "").localeCompare(b.name || "", "pt-BR"));
  const upcoming = routines
    .filter((r) => r.lastDoneDate !== today && r._status.state === "upcoming")
    .sort((a, b) => a._status.daysUntil - b._status.daysUntil);

  const parts = [];
  if (pending.length) parts.push(`${pending.length} pendente${pending.length > 1 ? "s" : ""}`);
  if (doneToday.length) parts.push(`${doneToday.length} feita${doneToday.length > 1 ? "s" : ""} hoje`);
  subEl.textContent = parts.length ? parts.join(" · ") : "tudo em dia";

  const section = (title, list) => list.length
    ? `<div class="section-title">${title}</div>` + list.map((r) => routineRow(r, today, projectMap)).join("")
    : "";
  listEl.innerHTML =
    section("Pendentes", pending) +
    section("Feitas hoje", doneToday) +
    section("Próximas", upcoming);

  // Liga ações de cada linha
  routines.forEach((r) => {
    const row = listEl.querySelector(`[data-id="${r.id}"]`);
    if (!row) return;
    row.querySelector(".routine-check").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDone(uid, r, today);
    });
    row.querySelector(".routine-main").addEventListener("click", () =>
      openRoutineDetail(uid, r)
    );
    row.querySelector(".routine-snooze")?.addEventListener("click", (e) => {
      e.stopPropagation();
      postponeRoutine(uid, r.id, addDays(today, 1))
        .then(() => toast("Adiada para amanhã"))
        .catch((err) => { console.error(err); toast("Erro"); });
    });
  });
}

function routineRow(r, today, projectMap = {}) {
  const st = r._status;
  const doneToday = r.lastDoneDate === today;
  const stateClass = doneToday ? "done" : st.state; // done | due | overdue | upcoming
  const badge = doneToday ? "feita hoje" : statusLabel(st);
  const proj = r.projectId ? projectMap[r.projectId] : null;
  const projSel = proj
    ? `<span class="sep">·</span><span class="task-proj"><span class="task-proj-dot" style="background:${proj.color}"></span>${escapeHtml(proj.name)}</span>`
    : "";

  return `
    <div class="routine-row state-${stateClass}" data-id="${r.id}">
      <button class="routine-check ${doneToday ? "checked" : ""}" aria-label="${doneToday ? "Feita hoje — tocar para desfazer" : "Marcar como feita"}">
        ${icons.checkSmall}
      </button>
      <div class="routine-main">
        <div class="routine-name">${escapeHtml(r.name)}</div>
        <div class="routine-meta">
          <span class="dot" style="background:${r.color}"></span>
          ${frequencyLabel(r.frequency)}
          <span class="sep">·</span>
          <span class="routine-badge">${badge}</span>
          ${projSel}
        </div>
      </div>
      ${!doneToday && st.state !== "upcoming"
        ? `<button class="task-snooze routine-snooze" aria-label="Adiar para amanhã">${icons.snooze}</button>`
        : ""}
    </div>`;
}

async function toggleDone(uid, routine, today) {
  const doneToday = routine.lastDoneDate === today;
  try {
    if (doneToday) {
      await undoRoutineDone(uid, routine.id, today);
      toast("Marcação desfeita");
    } else {
      const already = await hasEntryOn(uid, routine.id, today);
      if (!already) await markRoutineDone(uid, routine, today);
      else {
        // já havia entry hoje: só garante que lastDoneDate aponte para hoje
        await markRoutineDone(uid, routine, today);
      }
      toast("Feita hoje ✓");
    }
  } catch (err) {
    console.error(err);
    toast("Não foi possível atualizar");
  }
}

// ---- Formulário de criação / edição ----
function openRoutineForm(uid, routine = null) {
  const editing = !!routine;
  const freq = routine?.frequency || { unit: "day", n: 1 };
  const color = routine?.color || COLORS[0];
  // Data da próxima ocorrência atual (para edição), se for futura.
  let nextValue = "";
  if (routine) {
    const st = routineStatus(routine.frequency, routine.lastDoneDate, todayKey(), routine.dueOverride);
    if (st.state === "upcoming") nextValue = st.dueDate;
  }

  const { close } = openModal(`
    <h2 class="modal-title">${editing ? "Editar rotina" : "Nova rotina"}</h2>
    <label class="field">
      <span class="field-label">Nome</span>
      <input id="r-name" type="text" placeholder="Ex.: Fazer a barba" value="${editing ? escapeHtml(routine.name) : ""}" />
    </label>

    <div class="field">
      <span class="field-label">Repetir a cada</span>
      <div class="freq-row">
        <input id="r-n" type="number" min="1" value="${freq.n}" inputmode="numeric" />
        <select id="r-unit">
          <option value="day"   ${freq.unit === "day" ? "selected" : ""}>dia(s)</option>
          <option value="week"  ${freq.unit === "week" ? "selected" : ""}>semana(s)</option>
          <option value="month" ${freq.unit === "month" ? "selected" : ""}>mês(es)</option>
        </select>
      </div>
      <p class="freq-preview" id="r-preview"></p>
    </div>

    <label class="field">
      <span class="field-label">Próxima vez em (opcional)</span>
      <input id="r-next" type="date" value="${nextValue}" />
      <p class="freq-preview">${editing
        ? "Muda só a próxima ocorrência. Depois, segue a repetição a partir de quando você fizer."
        : "Em branco: começa hoje."}</p>
    </label>

    <div class="field">
      <span class="field-label">Cor</span>
      <div class="color-row" id="r-colors">
        ${COLORS.map((c) => `<button type="button" class="swatch ${c === color ? "sel" : ""}" data-c="${c}" style="background:${c}"></button>`).join("")}
      </div>
    </div>

    <label class="field">
      <span class="field-label">Projeto (opcional)</span>
      <select id="r-project">
        <option value="">Sem projeto</option>
      </select>
    </label>

    <div class="modal-actions">
      ${editing ? '<button class="btn-ghost" id="r-archive">Arquivar</button>' : '<span></span>'}
      <div style="display:flex;gap:8px">
        <button class="btn-ghost" id="r-cancel">Cancelar</button>
        <button class="btn-primary" id="r-save">${editing ? "Salvar" : "Criar"}</button>
      </div>
    </div>
  `);

  let chosen = color;
  const nameEl = document.getElementById("r-name");
  const nEl = document.getElementById("r-n");
  const unitEl = document.getElementById("r-unit");
  const preview = document.getElementById("r-preview");

  function updatePreview() {
    const n = Math.max(1, parseInt(nEl.value || "1", 10));
    preview.textContent = "Repetição: " + frequencyLabel({ unit: unitEl.value, n });
  }
  nEl.addEventListener("input", updatePreview);
  unitEl.addEventListener("change", updatePreview);
  updatePreview();

  document.getElementById("r-colors").addEventListener("click", (e) => {
    const b = e.target.closest(".swatch");
    if (!b) return;
    chosen = b.dataset.c;
    document.querySelectorAll("#r-colors .swatch").forEach((s) => s.classList.toggle("sel", s === b));
  });

  document.getElementById("r-cancel").addEventListener("click", close);

  // Popula o seletor de projetos (leitura pontual) e pré-seleciona o atual.
  const projectEl = document.getElementById("r-project");
  listActiveProjects(uid).then((projects) => {
    projects.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      projectEl.appendChild(opt);
    });
    if (editing && routine.projectId) projectEl.value = routine.projectId;
  }).catch((err) => console.error("Falha ao listar projetos:", err));

  document.getElementById("r-save").addEventListener("click", async () => {
    const name = nameEl.value.trim();
    if (!name) { nameEl.focus(); toast("Dê um nome à rotina"); return; }
    const n = Math.max(1, parseInt(nEl.value || "1", 10));
    const frequency = { unit: unitEl.value, n };
    const projectId = projectEl.value || null;
    const nextDate = document.getElementById("r-next").value || null;
    try {
      if (editing) {
        const patch = { name, frequency, color: chosen, projectId };
        // Só grava a próxima data se o usuário mudou o campo.
        if ((nextDate || "") !== nextValue) patch.dueOverride = nextDate;
        await updateRoutine(uid, routine.id, patch);
        toast("Rotina atualizada");
      } else {
        await createRoutine(uid, { name, frequency, color: chosen, projectId, dueOverride: nextDate });
        toast("Rotina criada");
      }
      close();
    } catch (err) {
      console.error(err);
      toast("Erro ao salvar");
    }
  });

  if (editing) {
    document.getElementById("r-archive").addEventListener("click", async () => {
      const ok = await confirmModal(`Arquivar “${escapeHtml(routine.name)}”? Ela sai da lista, mas o histórico é preservado.`, { okLabel: "Arquivar" });
      if (!ok) return;
      try { await archiveRoutine(uid, routine.id); toast("Rotina arquivada"); close(); }
      catch (err) { console.error(err); toast("Erro ao arquivar"); }
    });
  }
}

// ---- Detalhe / histórico ----
async function openRoutineDetail(uid, routine) {
  const st = routineStatus(routine.frequency, routine.lastDoneDate, undefined, routine.dueOverride);
  const { close, overlay } = openModal(`
    <div class="detail-head">
      <h2 class="modal-title" style="margin:0">${escapeHtml(routine.name)}</h2>
      <button class="icon-btn" id="d-edit" aria-label="Editar">${icons.pencil}</button>
    </div>
    <div class="detail-meta">
      <span class="dot" style="background:${routine.color}"></span>
      ${frequencyLabel(routine.frequency)} · <span class="state-${st.state} pill">${statusLabel(st)}</span>
    </div>
    <p class="detail-next">${st.state === "overdue"
      ? "Pendente — pode fazer quando der"
      : `Próxima: ${relativeDayLabel(st.dueDate)} (${st.dueDate.split("-").reverse().join("/")})`}</p>
    <h3 class="detail-section">Histórico</h3>
    <div id="d-history" class="history"><p class="empty">Carregando…</p></div>
    <div class="modal-actions">
      <button class="btn-ghost" id="d-close">Fechar</button>
    </div>
  `);

  document.getElementById("d-close").addEventListener("click", close);
  document.getElementById("d-edit").addEventListener("click", () => {
    close();
    openRoutineForm(uid, routine);
  });

  try {
    const entries = await loadEntries(uid, routine.id);
    const hist = document.getElementById("d-history");
    if (!entries.length) {
      hist.innerHTML = `<p class="empty">Nenhuma execução registrada ainda.</p>`;
    } else {
      hist.innerHTML = entries.map((e) =>
        `<div class="history-item">
           ${icons.checkSmall}
           <span>${e.date.split("-").reverse().join("/")}</span>
           <span class="history-rel">${relativeDayLabel(e.date)}</span>
         </div>`
      ).join("");
    }
  } catch (err) {
    console.error(err);
  }
}

// ---- Reorganizar pendentes ----
// Pendentes = atrasadas ou vencendo hoje, ainda não feitas hoje.
export function pendingRoutines(routines, today = todayKey()) {
  return routines.filter((r) => r.lastDoneDate !== today &&
    (r._status?.state === "overdue" || r._status?.state === "due"));
}

const PER_DAY_OPTIONS = [2, 3, 4, 5];

// Modal com a escolha de quantas por dia e a prévia de cada dia.
// Usado pelo botão da aba Rotinas e pelo cartão da tela Hoje.
export function openReorganize(uid, pending, today = todayKey(), perDay = 3) {
  if (!pending.length) { toast("Nada pendente"); return; }
  const { close, overlay } = openModal(`
    <h2 class="modal-title">Reorganizar pendentes</h2>
    <p class="reorg-intro">${pending.length} rotinas distribuídas a partir de hoje.
      As de intervalo mais longo vêm primeiro; as curtas, que voltam logo, ficam para depois.
      Nada é marcado como feito.</p>
    <div class="field">
      <span class="field-label">Quantas por dia</span>
      <div class="chip-row" id="reorg-n">
        ${PER_DAY_OPTIONS.map((n) => `<button type="button" class="chip ${n === perDay ? "sel" : ""}" data-n="${n}">${n}</button>`).join("")}
      </div>
    </div>
    <div class="reorg-preview" id="reorg-preview"></div>
    <div class="modal-actions">
      <span></span>
      <div style="display:flex;gap:8px">
        <button class="btn-ghost" id="reorg-cancel">Cancelar</button>
        <button class="btn-primary" id="reorg-ok">Reorganizar</button>
      </div>
    </div>
  `);
  const byId = Object.fromEntries(pending.map((r) => [r.id, r]));
  const previewEl = overlay.querySelector("#reorg-preview");
  let plan = [];
  function preview() {
    plan = planRestart(pending, perDay, today);
    const days = {};
    plan.forEach(({ id, date }) => (days[date] ||= []).push(byId[id].name));
    previewEl.innerHTML = Object.entries(days).map(([date, names]) => `
      <div class="reorg-day">
        <span class="reorg-date">${date === today ? "Hoje" : formatHeaderDate(fromDayKey(date))}</span>
        <span class="reorg-names">${names.map(escapeHtml).join(" · ")}</span>
      </div>`).join("");
  }
  preview();
  overlay.querySelector("#reorg-n").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    perDay = +b.dataset.n;
    overlay.querySelectorAll("#reorg-n .chip").forEach((c) => c.classList.toggle("sel", c === b));
    preview();
  });
  overlay.querySelector("#reorg-cancel").addEventListener("click", close);
  overlay.querySelector("#reorg-ok").addEventListener("click", async () => {
    try {
      await rescheduleRoutines(uid, plan);
      toast("Rotinas reorganizadas ✓");
      close();
    } catch (err) { console.error(err); toast("Não foi possível reorganizar"); }
  });
}
