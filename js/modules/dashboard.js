// modules/dashboard.js
// Dashboard "Hoje" — a tela principal do aplicativo.
//
// Não possui dados próprios: agrega Rotinas e Tarefas em tempo real.
// Blocos (conforme decisão fechada):
//   - resumo de fechamento do dia
//   - rotinas vencendo hoje / atrasadas
//   - tarefas de hoje / atrasadas
//   - próximos vencimentos (rotinas + tarefas, janela curta)
//   - projetos ativos  [slot: preenchido na fatia (e)]
//
// Tudo é acionável inline: marcar rotina, concluir tarefa, adiar.

import {
  watchRoutines, markRoutineDone, undoRoutineDone,
} from "./routines-data.js";
import { routineStatus, statusLabel, frequencyLabel, planRestart } from "./routines-logic.js";
import { watchTasks, setTaskDone } from "./tasks-data.js";
import { tasksForToday, upcomingTasks, taskDateState, taskDateLabel } from "./tasks-logic.js";
import { watchProjects } from "./projects-data.js";
import { watchEvents } from "./events-data.js";
import { watchDeadlines } from "./deadlines-data.js";
import { deadlineItems, groupDeadlines, urgency, daysLabel } from "./deadlines-logic.js";
import { openSnooze } from "./snooze.js";
import { eventsToday, eventsSoon, yearsLabel } from "./events-logic.js";
import { eventRow, openEventForm } from "./events.js";
import { openReorganize, pendingRoutines } from "./routines.js";
import { projectProgress, nextAction, staleDays } from "./projects-logic.js";
import { escapeHtml } from "../lib/util.js";
import { todayKey, relativeDayLabel, diffDays, addDays, fromDayKey, formatHeaderDate, shortDate } from "../lib/dates.js";
import { icons } from "../lib/icons.js";
import { toast, confirmModal } from "../lib/ui.js";
import { navigate } from "../router.js";

const UPCOMING_WINDOW = 3; // dias de antecipação
const RESTART_PER_DAY = 3; // "Recomeçar": quantas rotinas por dia

export function renderDashboard(container, ctx) {
  const { uid } = ctx;

  container.innerHTML = `<div id="dash"><p class="empty">Carregando…</p></div>`;
  const dashEl = document.getElementById("dash");

  // Estado local: preenchido pelos listeners; re-renderiza a cada mudança.
  const state = { routines: null, tasks: null, projects: null, events: [], deadlines: [] };

  function paint() {
    // Aguarda rotinas e tarefas (essenciais); projetos podem chegar depois.
    if (state.routines === null || state.tasks === null) return;
    renderDash(dashEl, uid, state);
  }

  const unsubR = watchRoutines(uid, (routines) => {
    const today = todayKey();
    routines.forEach((r) => { r._status = routineStatus(r.frequency, r.lastDoneDate, today, r.dueOverride); });
    state.routines = routines;
    paint();
  });

  const unsubT = watchTasks(uid, (tasks) => {
    state.tasks = tasks;
    paint();
  });

  const unsubP = watchProjects(uid, (projects) => {
    state.projects = projects;
    paint();
  });

  const unsubE = watchEvents(uid, (events) => {
    state.events = events;
    paint();
  });

  const unsubD = watchDeadlines(uid, (deadlines) => {
    state.deadlines = deadlines;
    paint();
  });

  // Cleanup do roteador: encerra os listeners.
  return () => { unsubR(); unsubT(); unsubP(); unsubE(); unsubD(); };
}

function renderDash(el, uid, state) {
  const today = todayKey();
  const { routines, tasks } = state;

  // --- Seleções ---
  const routinesDue = routines.filter((r) => r._status.state === "due" && r.lastDoneDate !== today);
  const routinesOverdue = routines.filter((r) => r._status.state === "overdue");
  const routinesDoneToday = routines.filter((r) => r.lastDoneDate === today);
  const tasksNow = tasksForToday(tasks, today); // atrasadas + hoje
  const tasksSoon = upcomingTasks(tasks, UPCOMING_WINDOW, today);
  const routinesSoon = routines
    .filter((r) =>
      r._status.state === "upcoming" &&
      r._status.daysUntil <= UPCOMING_WINDOW &&
      r.lastDoneDate !== today // já feita hoje: não repetir na antecipação
    )
    .sort((a, b) => a._status.daysUntil - b._status.daysUntil);

  // --- Resumo de fechamento ---
  const pendingRoutines = routinesDue.length + routinesOverdue.length;
  const pendingTasks = tasksNow.length;
  const doneToday = routinesDoneToday.length;

  let html = summaryBlock(pendingRoutines, pendingTasks, doneToday);

  // --- Agenda de hoje: compromissos e datas anuais (sem checkbox) ---
  const agenda = eventsToday(state.events || [], today);
  if (agenda.length) {
    html += `<div class="section-title">Agenda de hoje</div>`;
    html += `<div class="dash-agenda">` +
      agenda.map((ev) => eventRow({ ev, date: today, days: 0 }, today, { compact: true })).join("") +
      `</div>`;
  }

  // --- Rotinas: atrasadas + vence hoje (juntas, atrasadas primeiro) ---
  const routinesNow = [...routinesOverdue, ...routinesDue];
  if (routinesNow.length) {
    html += `<div class="section-title">Rotinas de hoje</div>`;
    // Muitas pendentes acumuladas: oferece recomeçar sem culpa.
    if (routinesOverdue.length && routinesNow.length > RESTART_PER_DAY) {
      html += restartBlock(routinesNow.length);
    }
    html += routinesNow.map((r) => dashRoutineRow(r, false)).join("");
  }
  // Feitas hoje ficam visíveis, esmaecidas, para permitir desfazer.
  if (routinesDoneToday.length) {
    html += routinesDoneToday.map((r) => dashRoutineRow(r, true)).join("");
  }
  if (!routinesNow.length && !routinesDoneToday.length) {
    html += `<div class="section-title">Rotinas de hoje</div>
             <p class="dash-empty">Nenhuma rotina para hoje.</p>`;
  }

  // --- Tarefas: atrasadas + hoje ---
  html += `<div class="section-title">Tarefas</div>`;
  if (tasksNow.length) {
    html += tasksNow.map((t) => dashTaskRow(t)).join("");
  } else {
    html += `<p class="dash-empty">Nenhuma tarefa para hoje.</p>`;
  }

  // --- Prazos: vencidos, da semana e já no período de aviso ---
  // (Tarefas com prazo já aparecem acima e em "Próximos dias".)
  html += deadlinesBlock(state.deadlines, today);

  // --- Próximos dias (antecipação) ---
  const soonItems = [
    ...routinesSoon.map((r) => ({
      kind: "routine", name: r.name, days: r._status.daysUntil,
      date: r._status.dueDate, color: r.color,
    })),
    ...tasksSoon.map((t) => ({
      kind: "task", name: t.title, days: diffDays(today, t.dueDate),
      date: t.dueDate, color: null,
    })),
    ...eventsSoon(state.events || [], today).map(({ ev, date, days }) => {
      const years = yearsLabel(ev, date);
      return {
        kind: "event", emoji: ev.kind === "yearly" && ev.isBirthday ? "🎂" : ev.kind === "yearly" ? "🔁" : "📅",
        name: ev.title + (ev.kind === "once" && ev.time ? ` · ${ev.time}` : "") + (years ? ` · ${years}` : ""),
        days, date, color: null,
      };
    }),
  ].sort((a, b) => a.days - b.days);

  if (soonItems.length) {
    html += `<div class="section-title">Próximos dias</div>`;
    html += `<div class="soon-card">` + soonItems.map((i) => `
      <div class="soon-item">
        <span class="soon-icon">${i.kind === "event" ? `<span class="soon-emoji">${i.emoji}</span>` : i.kind === "routine" ? icons.rotinas : icons.tarefas}</span>
        <span class="soon-name">${escapeHtml(i.name)}</span>
        <span class="soon-when">${relativeDayLabel(i.date)}</span>
      </div>`).join("") + `</div>`;
  }

  // --- Projetos ativos ---
  const activeProjects = (state.projects || []).filter((p) => p.status === "active");
  if (activeProjects.length) {
    html += `<div class="section-title">Projetos ativos</div>`;
    html += `<div class="dash-projects">` + activeProjects.map((p) => {
      const ptasks = (state.tasks || []).filter((t) => t.projectId === p.id && t.status !== "archived");
      const prog = projectProgress(ptasks);
      const next = nextAction(ptasks);
      const stale = staleDays(p, ptasks);
      return `
        <div class="dash-proj" data-kind="project" data-id="${p.id}">
          <span class="proj-color" style="background:${p.color}"></span>
          <div class="dash-proj-main">
            <span class="dash-proj-name"><span class="dash-proj-title">${escapeHtml(p.name)}</span>${stale ? `<span class="proj-stale">parado</span>` : ""}</span>
            ${next ? `<span class="dash-proj-next">${escapeHtml(next.title)}</span>` : ""}
          </div>
          <div class="bar bar-sm"><div class="bar-fill" style="width:${prog.pct}%;background:${p.color}"></div></div>
          <span class="dash-proj-count">${prog.done}/${prog.total}</span>
        </div>`;
    }).join("") + `</div>`;
  }

  el.innerHTML = html;
  wireActions(el, uid, state, today);
}

const DEADLINES_SHOWN = 4;
function deadlinesBlock(deadlines, today) {
  const g = groupDeadlines(deadlineItems(deadlines, [], today));
  const list = [...g.now, ...g.prepare];
  if (!list.length) return "";
  return `
    <div class="section-title">Prazos</div>
    <div class="soon-card">${list.slice(0, DEADLINES_SHOWN).map((i) => `
      <button class="soon-item soon-btn" data-go="/prazos">
        <span class="dl-dot u-${urgency(i.days)}"></span>
        <span class="soon-name">${escapeHtml(i.title)}${i.step ? ` · ${escapeHtml(i.step)}` : ""}</span>
        <span class="dl-days u-${urgency(i.days)}">${daysLabel(i.days)}</span>
      </button>`).join("")}
      ${list.length > DEADLINES_SHOWN ? `<button class="soon-item soon-btn" data-go="/prazos"><span class="soon-name">Mais ${list.length - DEADLINES_SHOWN}, ver todos</span></button>` : ""}
    </div>`;
}

function restartBlock(count) {
  const days = Math.ceil(count / RESTART_PER_DAY);
  return `
    <div class="dash-restart">
      <div class="dash-restart-text">
        <strong>${count} rotinas acumularam.</strong>
        Recomece de hoje: ${RESTART_PER_DAY} por dia, nos próximos ${days} dias.
      </div>
      <button class="btn-primary dash-restart-btn" id="dash-restart">Recomeçar a partir de hoje</button>
    </div>`;
}

function summaryBlock(pendingRoutines, pendingTasks, doneToday) {
  const total = pendingRoutines + pendingTasks;
  let msg;
  if (total === 0) {
    msg = doneToday > 0
      ? `Tudo em dia. ${doneToday} rotina${doneToday > 1 ? "s" : ""} concluída${doneToday > 1 ? "s" : ""} hoje.`
      : "Nada pendente para hoje.";
  } else {
    const parts = [];
    if (pendingRoutines) parts.push(`${pendingRoutines} rotina${pendingRoutines > 1 ? "s" : ""}`);
    if (pendingTasks) parts.push(`${pendingTasks} tarefa${pendingTasks > 1 ? "s" : ""}`);
    msg = `Faltam ${parts.join(" · ")}`;
  }
  return `<div class="dash-summary ${total === 0 ? "clear" : ""}">${msg}</div>`;
}

function dashRoutineRow(r, doneToday) {
  const st = r._status;
  const stateClass = doneToday ? "done" : st.state;
  const badge = doneToday ? "feita hoje" : statusLabel(st);
  return `
    <div class="routine-row state-${stateClass}" data-kind="routine" data-id="${r.id}">
      <button class="routine-check ${doneToday ? "checked" : ""}" aria-label="${doneToday ? "Desfazer" : "Marcar como feita"}">
        ${icons.checkSmall}
      </button>
      <div class="routine-main">
        <div class="routine-name">${escapeHtml(r.name)}</div>
        <div class="routine-meta">
          <span class="dot" style="background:${r.color}"></span>
          ${frequencyLabel(r.frequency)}
          <span class="sep">·</span>
          <span class="routine-badge">${badge}</span>
        </div>
      </div>
      ${doneToday ? "" : `<button class="task-snooze routine-snooze" aria-label="Adiar">${icons.snooze}</button>`}
    </div>`;
}

function dashTaskRow(t) {
  const state = taskDateState(t);
  return `
    <div class="task-row state-${state}" data-kind="task" data-id="${t.id}">
      <button class="task-check" aria-label="Concluir">${icons.checkSmall}</button>
      <div class="task-main">
        <div class="task-title">${escapeHtml(t.title)}</div>
        ${t.dueDate ? `<div class="task-meta"><span class="task-badge state-${state}">${taskDateLabel(t, relativeDayLabel, shortDate)}</span>${t.durationMin ? `<span class="task-dur">${t.durationMin} min</span>` : ""}</div>` : ""}
      </div>
      <button class="task-snooze" aria-label="Adiar">${icons.snooze}</button>
    </div>`;
}

function wireActions(el, uid, state, today) {
  // Rotinas
  el.querySelectorAll('[data-kind="routine"]').forEach((row) => {
    const r = state.routines.find((x) => x.id === row.dataset.id);
    if (!r) return;
    row.querySelector(".routine-check").addEventListener("click", async (e) => {
      e.stopPropagation();
      try {
        if (r.lastDoneDate === today) {
          await undoRoutineDone(uid, r.id, today);
          toast("Marcação desfeita");
        } else {
          await markRoutineDone(uid, r, today);
          toast("Feita hoje ✓");
        }
      } catch (err) { console.error(err); toast("Não foi possível atualizar"); }
    });
    row.querySelector(".routine-snooze")?.addEventListener("click", (e) => {
      e.stopPropagation();
      openSnooze(uid, "routine", r);
    });
    row.querySelector(".routine-main").addEventListener("click", () => navigate("/rotinas"));
  });

  // Recomeçar a partir de hoje: mesma janela da aba Rotinas
  el.querySelector("#dash-restart")?.addEventListener("click", () => {
    openReorganize(uid, pendingRoutines(state.routines, today), today, RESTART_PER_DAY);
  });

  // Tarefas
  el.querySelectorAll('[data-kind="task"]').forEach((row) => {
    const t = state.tasks.find((x) => x.id === row.dataset.id);
    if (!t) return;
    row.querySelector(".task-check").addEventListener("click", (e) => {
      e.stopPropagation();
      setTaskDone(uid, t.id, true, t.title).then(() => toast("Concluída ✓")).catch(() => toast("Erro"));
    });
    row.querySelector(".task-snooze").addEventListener("click", (e) => {
      e.stopPropagation();
      openSnooze(uid, "task", t);
    });
    row.querySelector(".task-main").addEventListener("click", () => navigate("/tarefas"));
  });

  // Datas da agenda: abre o formulário (com o botão do Google Agenda)
  el.querySelectorAll('[data-kind="event"]').forEach((row) => {
    const ev = (state.events || []).find((x) => x.id === row.dataset.id);
    if (ev) row.addEventListener("click", () => openEventForm(uid, ev));
  });

  el.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => navigate(b.dataset.go)));

  // Projetos
  el.querySelectorAll('[data-kind="project"]').forEach((row) => {
    row.addEventListener("click", () => navigate("/projetos"));
  });
}
