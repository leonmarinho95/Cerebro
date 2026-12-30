// modules/dashboard.js
// Tela "Hoje".
//
//   Céu        muda com a hora; cada coisa feita hoje acende uma luz. No
//              horizonte, a frase do dia (toque: explicação e busca).
//   Agora      UMA tarefa sugerida, com o motivo. As outras ficam recolhidas.
//   Seu dia    compromissos e rotinas de hoje; um toque marca a rotina.
//   Abaixo     prazos chegando, próximos dias e projetos.
//
// Cada bloco só é redesenhado se o conteúdo mudou, e os toques são tratados
// em um único ponto (data-act): nada pisca nem perde o foco.

import { watchRoutines, markRoutineDone, undoRoutineDone } from "./routines-data.js";
import { routineStatus, frequencyLabel } from "./routines-logic.js";
import { watchTasks } from "./tasks-data.js";
import { finishTask, setTasksMode } from "./tasks.js";
import { upcomingTasks } from "./tasks-logic.js";
import { watchProjects } from "./projects-data.js";
import { watchEvents } from "./events-data.js";
import { deadlineItems, urgency, daysLabel } from "./deadlines-logic.js";
import { openSnooze } from "./snooze.js";
import { eventsToday, eventsSoon, yearsLabel } from "./events-logic.js";
import { openEventForm } from "./events.js";
import { openReorganize, pendingRoutines } from "./routines.js";
import { projectProgress, nextAction, staleDays } from "./projects-logic.js";
import { watchDayLog } from "./log-data.js";
import { watchDay, saveDayLine } from "./days-data.js";
import {
  nowQueue, reasonFor, nextTimed, freeLabel, toMinutes, skyAt, lightSpots, inkOn, MAX_LIGHTS,
} from "./today-logic.js";
import { escapeHtml } from "../lib/util.js";
import { todayKey, relativeDayLabel, diffDays, addDays } from "../lib/dates.js";
import { icons } from "../lib/icons.js";
import { applyTheme } from "../lib/theme.js";
import { toast } from "../lib/ui.js";
import { openQuote, askImportOnOpen } from "./quotes.js";
import { watchQuotes, markShown, watchReminder, remindQuotesAfter } from "./quotes-data.js";
import { pickQuote, reminderText, REMIND_LATER } from "./quotes-logic.js";
import { watchBooks, watchReadingSettings } from "./reading-data.js";
import { currentReading, progressLabel, readToday, unitLabel } from "./reading-logic.js";
import { openReadingLog } from "./reading.js";
import { APPS } from "./apps-config.js";
import { linkedApps, watchApp } from "./apps-data.js";
import { summarize } from "./apps-logic.js";
import { isWide } from "../lib/screen.js";
import { navigate } from "../router.js";

const UPCOMING_WINDOW = 3;  // dias de antecipação em "Próximos dias"
const RESTART_PER_DAY = 3;  // "Recomeçar": quantas rotinas por dia
const DEADLINES_SHOWN = 4;
const APP_ITEMS = 4;
const NIGHT_HOUR = 20;      // a partir daqui aparece "Uma linha sobre hoje"
const SKY_H = 304;
const TASK_LIGHT = "#f2c14e";
const EVENT_COLOR = "#b9adf7";
const BOOK_COLOR = "#f2c14e";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function renderDashboard(container, ctx) {
  const { uid } = ctx;
  const today = todayKey();
  document.body.classList.add("on-today");
  container.innerHTML = `
    <section class="sky">
      <div id="sky"></div>
      <div id="quote"></div>
    </section>
    <div class="today">
      <section class="now" id="now" aria-live="polite"><p class="now-wait">Carregando…</p></section>
      <section id="day-line" hidden>
        <label class="today-h" for="line-input">Uma linha sobre hoje</label>
        <p class="line-ask" id="line-ask"></p>
        <div class="line-row">
          <input id="line-input" type="text" maxlength="200" placeholder="Se quiser" autocomplete="off" />
          <button class="btn-primary" id="line-save">Guardar</button>
        </div>
      </section>
      <div id="rest"></div>
      <div id="side"></div>
    </div>`;
  const $ = (s) => container.querySelector(s);

  const state = {
    routines: null, tasks: null, projects: [], events: [], log: null,
    skipped: [],        // tarefas puladas em "Ver outra" (só nesta visita)
    showMore: false,
    quotes: null, quote: null, remindAfter: undefined,
    books: [], reading: {},
    links: linkedApps(uid), apps: {},   // outros apps ligados neste aparelho
  };
  const drawn = {};
  const put = (sel, html) => {
    if (drawn[sel] === html) return;
    drawn[sel] = html;
    $(sel).innerHTML = html;
  };

  function paint() {
    if (state.routines === null || state.tasks === null) return;
    const now = new Date();
    const view = compute(state, today, now.getHours() * 60 + now.getMinutes());
    put("#now", nowCard(view, state));
    put("#rest", dayHtml(view, state, today));
    put("#side", sideHtml(state, today));
  }

  // --- Frase do dia ---
  // A escolha fica gravada (lastShown), para ser a mesma em todos os aparelhos.
  // Por isso espera o servidor antes de sortear; sem rede, decide sozinho.
  let quoteWait = null;
  function paintQuote(fromCache) {
    const q = pickQuote(state.quotes, today);
    if (fromCache && navigator.onLine && q?.lastShown !== today) {
      quoteWait ??= setTimeout(() => paintQuote(false), 4000);
      return;
    }
    clearTimeout(quoteWait);
    state.quote = q;
    if (q && q.lastShown !== today) markShown(uid, q.id, today).catch(console.error);
    put("#quote", q ? `
      <button class="sky-quote" data-act="quote">
        <span class="sky-quote-text">“${escapeHtml(q.text)}”</span>
        <span class="sky-quote-by">${q.by ? `${escapeHtml(q.by)} · ` : ""}<u>${q.mean ? "entenda a frase" : "ver mais"}</u></span>
      </button>` : `
      <button class="sky-quote" data-act="quotes"><span class="sky-quote-by"><u>Adicionar frases para o dia</u></span></button>`);
    $("#line-ask").textContent = q?.ask || "";
  }

  // --- Céu ---
  const seen = new Map(); // id da luz -> quando apareceu (0 = já estava ao abrir)
  let firstLights = true;
  function paintSky() {
    const lights = (state.log || []).slice(0, MAX_LIGHTS);
    const colors = Object.fromEntries((state.routines || []).map((r) => [r.id, r.color]));
    const el = $("#sky");
    lights.forEach((l) => { if (!seen.has(l.id)) seen.set(l.id, firstLights ? 0 : Date.now()); });
    // Desfeita: some do mapa, para acender de novo se for refeita.
    if (state.log) for (const id of seen.keys()) if (!lights.some((l) => l.id === id)) seen.delete(id);
    // "Nova" por pouco mais que a animação: um redesenho no meio não a corta.
    const isNew = (id) => Date.now() - seen.get(id) < 1300;
    put("#sky", skyHtml(new Date(), el.clientWidth || 390, lights, colors, isNew, (state.log || []).length));
    if (state.log) firstLights = false;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", skyAt(hourOf(new Date())).top);
  }
  const paintLine = () => {
    $("#day-line").hidden = new Date().getHours() < NIGHT_HOUR && !$("#line-input").value;
  };

  paintSky();
  paintLine();

  const unsubs = [
    watchRoutines(uid, (routines) => {
      routines.forEach((r) => { r._status = routineStatus(r.frequency, r.lastDoneDate, today, r.dueOverride); });
      state.routines = routines;
      paint();
      paintSky();
    }),
    watchTasks(uid, (tasks) => { state.tasks = tasks; paint(); }),
    watchProjects(uid, (projects) => { state.projects = projects; paint(); }),
    watchEvents(uid, (events) => { state.events = events; paint(); }),
    watchDayLog(uid, today, (log) => { state.log = log; paint(); paintSky(); }),
    watchQuotes(uid, (quotes, fromCache) => { state.quotes = quotes; paintQuote(fromCache); paint(); }),
    watchBooks(uid, (books) => { state.books = books; paint(); }),
    watchReadingSettings(uid, (s) => { state.reading = s; paint(); }),
    watchReminder(uid, (day) => { state.remindAfter = day; paint(); }),
    watchDay(uid, today, (d) => {
      const input = $("#line-input");
      if (document.activeElement !== input) input.value = d.line || "";
      paintLine();
    }),
  ];

  for (const id of Object.keys(state.links)) {
    if (APPS[id]?.config) unsubs.push(watchApp(uid, id, (v) => { state.apps[id] = v; paint(); }));
  }

  // A cada minuto o sol anda e "livre até" se atualiza.
  const timer = setInterval(() => {
    if (todayKey() !== today) { navigate("/hoje"); return; }
    paint(); paintSky(); paintLine();
  }, 60000);
  const onResize = () => paintSky();
  window.addEventListener("resize", onResize);

  // --- Toques ---
  // O container é reaproveitado entre telas: sem remover na saída, voltar a
  // Hoje somaria outro ouvinte e cada toque valeria por dois.
  const onClick = (e) => {
    const b = e.target.closest("[data-act]");
    if (b) act(b.dataset.act, b.dataset.id);
  };
  container.addEventListener("click", onClick);
  function act(name, id) {
    const task = () => state.tasks.find((t) => t.id === id);
    const routine = () => state.routines.find((r) => r.id === id);
    switch (name) {
      case "done": buzz(); finishTask(uid, task()); break;
      case "snooze": openSnooze(uid, "task", task()); break;
      case "skip": state.skipped = [...state.skipped.filter((x) => x !== id), id]; paint(); break;
      case "more": state.showMore = !state.showMore; paint(); break;
      case "routine": toggleRoutine(uid, routine(), today); break;
      case "routine-snooze": openSnooze(uid, "routine", routine()); break;
      case "book": {
        const { book, routine: linked } = currentReading(state.books, state.reading, state.routines);
        openReadingLog(uid, book, linked);
        break;
      }
      case "restart": openReorganize(uid, pendingRoutines(state.routines, today), today, RESTART_PER_DAY); break;
      case "event": openEventForm(uid, state.events.find((x) => x.id === id)); break;
      case "quote": openQuote(uid, state.quote); break;
      case "quotes": navigate("/frases"); break;
      case "quotes-add": askImportOnOpen(); navigate("/frases"); break;
      case "quotes-later":
        remindQuotesAfter(uid, addDays(today, REMIND_LATER)).catch(console.error);
        toast("Lembro de novo em uma semana");
        break;
      case "tasks": setTasksMode("list"); navigate("/tarefas"); break;
      case "radar": setTasksMode("radar"); navigate("/tarefas"); break;
      case "projects": navigate("/projetos"); break;
      case "apps": navigate("/apps"); break;
    }
  }

  const saveLine = () => {
    const input = $("#line-input");
    saveDayLine(uid, today, input.value).catch((err) => { console.error(err); toast("Não foi possível guardar"); });
    input.blur();
    toast(input.value.trim() ? "Guardado" : "Linha apagada");
  };
  $("#line-save").addEventListener("click", saveLine);
  $("#line-input").addEventListener("keydown", (e) => { if (e.key === "Enter") saveLine(); });

  return () => {
    unsubs.forEach((u) => u());
    container.removeEventListener("click", onClick);
    clearInterval(timer);
    clearTimeout(quoteWait);
    window.removeEventListener("resize", onResize);
    document.body.classList.remove("on-today");
    applyTheme(); // devolve a cor da barra do sistema
  };
}

const buzz = () => { try { navigator.vibrate?.(14); } catch { /* sem suporte */ } };
const hourOf = (d) => d.getHours() + d.getMinutes() / 60;

function toggleRoutine(uid, r, today) {
  const undo = r.lastDoneDate === today;
  if (!undo) buzz();
  (undo ? undoRoutineDone(uid, r.id, today) : markRoutineDone(uid, r, today))
    .catch((err) => { console.error(err); toast("Não foi possível atualizar"); });
  toast(undo ? "Marcação desfeita" : "Feita ✓ Toque de novo para desfazer");
}

/* ---------- O que mostrar ---------- */
function compute(state, today, nowMin) {
  const agenda = eventsToday(state.events, today).map((ev) => ({ ev, date: today }));
  const next = nextTimed(agenda, nowMin);
  const queue = nowQueue(state.tasks, next ? toMinutes(next.time) - nowMin : null, today);
  // Puladas vão para o fim, na ordem em que foram puladas.
  const order = [
    ...queue.filter((t) => !state.skipped.includes(t.id)),
    ...state.skipped.map((id) => queue.find((t) => t.id === id)).filter(Boolean),
  ];
  const doneToday = state.routines.filter((r) => r.lastDoneDate === today);
  const pending = state.routines
    .filter((r) => r.lastDoneDate !== today && (r._status.state === "due" || r._status.state === "overdue"))
    .sort((a, b) => a._status.daysUntil - b._status.daysUntil);
  const { book, routine } = currentReading(state.books, state.reading, state.routines);
  return { agenda, next, nowMin, order, doneToday, pending, book, linked: book ? routine : null };
}

/* ---------- Agora ---------- */
function nowCard(v, state) {
  const [t, ...others] = v.order;
  if (!t) {
    const left = v.pending.length;
    const did = v.doneToday.length || state.log?.length;
    const [title, text] = left
      ? ["Nenhuma tarefa para agora", `${left === 1 ? "Falta" : "Faltam"} ${plural(left, "rotina")} em Seu dia, no seu ritmo.`]
      : did ? ["Tudo em dia", "O resto do dia é seu."] : ["Nada marcado para hoje", "O dia está livre."];
    return `<h2 class="now-title">${title}</h2><p class="now-sub">${text}</p>
      <button class="now-link" data-act="tasks">Ver tarefas</button>`;
  }
  const why = reasonFor(t);
  const step = (t.checklist || []).find((c) => !c.done);
  return `
    <p class="now-sub">${escapeHtml(freeLabel(v.next, v.nowMin))}</p>
    <h2 class="now-title">${escapeHtml(t.title)}</h2>
    <p class="now-why tone-${why.tone}">${why.tone === "calm" ? icons.hoje : icons.alert}<span>${why.text}${t.durationMin ? ` · ${t.durationMin} min` : ""}</span></p>
    ${step ? `<p class="now-step">Próximo passo: ${escapeHtml(step.text)}</p>` : ""}
    <div class="now-actions">
      <button class="now-done" data-act="done" data-id="${t.id}">Feito</button>
      <button class="now-later" data-act="snooze" data-id="${t.id}">Adiar</button>
    </div>
    ${others.length ? `
      <div class="now-foot">
        <button class="now-link" data-act="skip" data-id="${t.id}">Ver outra</button>
        <button class="now-link" data-act="more" aria-expanded="${state.showMore}">${state.showMore ? "Recolher" : `Mais ${others.length} para hoje`}</button>
      </div>
      ${state.showMore ? `<div class="now-list">${others.map(moreRow).join("")}</div>` : ""}` : ""}`;
}

function moreRow(t) {
  const why = reasonFor(t);
  return `
    <div class="now-row">
      <button class="now-check" data-act="done" data-id="${t.id}" aria-label="Concluir: ${escapeHtml(t.title)}"><span></span></button>
      <div class="now-row-main"><span>${escapeHtml(t.title)}</span><small class="tone-${why.tone}">${why.text}</small></div>
      <button class="now-snz" data-act="snooze" data-id="${t.id}" aria-label="Adiar: ${escapeHtml(t.title)}">${icons.snooze}</button>
    </div>`;
}

/* ---------- Seu dia e o resto ---------- */
// Coluna da direita na tela larga; no celular, vem logo abaixo de "Seu dia".
function sideHtml(state, today) {
  return deadlinesHtml(state.tasks, today) + appsHtml(state, today) + soonHtml(state, today) + projectsHtml(state) + quotesHtml(state, today);
}

function dayHtml(v, state, today) {
  let html = "";
  // Com livro em leitura, a rotina ligada a ele dá lugar ao bloco do livro.
  const other = (r) => r.id !== v.linked?.id;
  const bookDone = v.book && (v.book.lastReadDay === today || v.linked?.lastDoneDate === today);
  const bookHtml = v.book ? [bookTile(v, state.reading.cue, bookDone, today)] : [];
  const tiles = [
    ...v.agenda.map(({ ev, date }) => eventTile(ev, date, v.nowMin)),
    ...(bookDone ? [] : bookHtml),
    ...v.pending.filter(other).map((r) => routineTile(r, false)),
    ...(bookDone ? bookHtml : []),
    ...v.doneToday.filter(other).map((r) => routineTile(r, true)),
  ];
  html += `<h2 class="today-h">Seu dia</h2>`;
  if (v.pending.length > RESTART_PER_DAY && v.pending.some((r) => r._status.state === "overdue")) {
    const days = Math.ceil(v.pending.length / RESTART_PER_DAY);
    html += `
      <div class="dash-restart">
        <div class="dash-restart-text"><strong>${v.pending.length} rotinas acumularam.</strong>
          Recomece de hoje: ${RESTART_PER_DAY} por dia, nos próximos ${days} dias.</div>
        <button class="btn-primary dash-restart-btn" data-act="restart">Recomeçar a partir de hoje</button>
      </div>`;
  }
  html += tiles.length ? `<div class="tiles">${tiles.join("")}</div>` : `<p class="dash-empty">Sem compromissos nem rotinas hoje.</p>`;
  return html;
}

// Lembrete de incluir frases: só quando as inéditas estão acabando.
function quotesHtml(state, today) {
  const text = state.quotes && state.remindAfter !== undefined && reminderText(state.quotes, state.remindAfter, today);
  if (!text) return "";
  return head("Frases do dia") + `
    <div class="quote-remind"><p>${text}</p>
      <div><button class="btn-primary" data-act="quotes-add">Adicionar</button><button class="btn-ghost" data-act="quotes-later">Depois</button></div>
    </div>`;
}

function eventTile(ev, date, nowMin) {
  const timed = ev.kind === "once" && ev.time;
  const past = timed && toMinutes(ev.time) <= nowMin;
  const top = [timed ? ev.time : "Hoje", past ? "já começou" : "", ev.place, yearsLabel(ev, date)].filter(Boolean).join(" · ");
  const name = (ev.kind === "yearly" && ev.isBirthday ? "🎂 " : "") + ev.title;
  return tile({ color: EVENT_COLOR, off: past, top, name, act: "event", id: ev.id });
}

function routineTile(r, done) {
  const late = r._status.state === "overdue" && r._status.lastDoneDate;
  const top = done ? "Feita ✓" : frequencyLabel(r.frequency) + (late ? ` · última ${relativeDayLabel(r.lastDoneDate)}` : "");
  return tile({ color: r.color || EVENT_COLOR, off: done, top, name: r.name, act: "routine", id: r.id, pressed: done, snooze: !done });
}

function bookTile(v, cue, done, today) {
  const got = readToday(v.book, today);
  const top = done ? `Lido hoje ✓${got ? ` · ${got} ${unitLabel(v.book.unit, got)}` : ""}` : cue || "Leitura";
  const due = v.linked && v.pending.includes(v.linked);
  return tile({
    color: BOOK_COLOR, off: done, top, name: v.book.title, sub: progressLabel(v.book, { short: true }),
    act: "book", id: v.book.id, snooze: due && !done, snoozeId: v.linked?.id,
  });
}

function tile({ color, off, top, name, sub = "", act, id, pressed = null, snooze = false, snoozeId = id }) {
  const style = off ? `border-color:${color}` : `background:${color};border-color:${color};color:${inkOn(color)}`;
  return `
    <div class="tile ${off ? "off" : ""}" style="${style}">
      <button class="tile-main" data-act="${act}" data-id="${id}" ${pressed === null ? "" : `aria-pressed="${pressed}"`}>
        <span class="tile-top ${snooze ? "with-snz" : ""}">${escapeHtml(top)}</span><span><span class="tile-name">${escapeHtml(name)}</span>${sub ? `<span class="tile-sub">${escapeHtml(sub)}</span>` : ""}</span>
      </button>
      ${snooze ? `<button class="tile-snz" data-act="routine-snooze" data-id="${snoozeId}" aria-label="Adiar: ${escapeHtml(name)}">${icons.snooze}</button>` : ""}
    </div>`;
}

const head = (title, link = "", act = "") =>
  `<div class="today-head"><h2 class="today-h">${title}</h2>${link ? `<button class="link-btn" data-act="${act}">${link}</button>` : ""}</div>`;

// Já no período de aviso, mas além de "Próximos dias".
function deadlinesHtml(tasks, today) {
  const list = deadlineItems(tasks, today).filter((i) => i.days > UPCOMING_WINDOW && i.days <= i.leadDays);
  if (!list.length) return "";
  return head("Prazos chegando", "Ver radar", "radar") + `
    <div class="soon-card">${list.slice(0, DEADLINES_SHOWN).map((i) => `
      <button class="soon-item soon-btn" data-act="radar">
        <span class="dl-dot u-${urgency(i.days)}"></span>
        <span class="soon-name">${escapeHtml(i.title)}${i.step ? ` · ${escapeHtml(i.step)}` : ""}</span>
        <span class="dl-days u-${urgency(i.days)}">${daysLabel(i.days)}</span>
      </button>`).join("")}
      ${list.length > DEADLINES_SHOWN ? `<button class="soon-item soon-btn" data-act="radar"><span class="soon-name">Mais ${list.length - DEADLINES_SHOWN}</span></button>` : ""}
    </div>`;
}

// Resumo, só leitura, dos apps conectados. Tocar abre o app.
function appsHtml(state, today) {
  return Object.keys(state.links).filter((id) => state.apps[id] && state.apps[id].state !== "loading").map((id) => {
    const { state: st, data } = state.apps[id];
    const app = APPS[id];
    const title = `<div class="today-head"><h2 class="today-h">${app.name}</h2><a class="link-btn" href="${app.href}" target="_blank" rel="noopener" aria-label="Abrir ${app.name}">Abrir</a></div>`;
    if (st !== "ok") {
      return title + `<div class="soon-card"><button class="soon-item soon-btn" data-act="apps"><span class="soon-name">${
        st === "denied" ? "Esta conta não tem acesso. Ver conexões" : "Conecte de novo para ver o resumo"}</span></button></div>`;
    }
    const sum = summarize(id, data, !!state.links[id].values, today);
    const shown = sum.items.length === APP_ITEMS + 1 ? APP_ITEMS + 1 : APP_ITEMS; // nunca "Mais 1"
    const more = sum.items.length - shown;
    const link = `href="${app.href}" target="_blank" rel="noopener"`;
    return title + `<div class="soon-card">
      ${sum.items.slice(0, shown).map((i) => `
        <a class="soon-item soon-btn" ${link}>
          <span class="dl-dot u-${i.tone}"></span><span class="soon-name">${escapeHtml(i.title)}</span>
          <span class="dl-days u-${i.tone}">${i.label}</span>
        </a>`).join("") || `<div class="soon-item"><span class="soon-name">${sum.empty}</span></div>`}
      ${more > 0 ? `<a class="soon-item soon-btn" ${link}><span class="soon-name">Mais ${more}</span></a>` : ""}
      ${sum.facts.map((t) => `<div class="soon-item app-fact">${escapeHtml(t)}</div>`).join("")}
    </div>`;
  }).join("");
}

function soonHtml(state, today) {
  const items = [
    ...state.routines
      .filter((r) => r._status.state === "upcoming" && r._status.daysUntil <= UPCOMING_WINDOW && r.lastDoneDate !== today)
      .map((r) => ({ icon: icons.rotinas, name: r.name, days: r._status.daysUntil, date: r._status.dueDate })),
    ...upcomingTasks(state.tasks, UPCOMING_WINDOW, today)
      .map((t) => ({ icon: icons.tarefas, name: t.title, days: diffDays(today, t.dueDate), date: t.dueDate, deadline: t.dueKind === "deadline" })),
    ...eventsSoon(state.events, today).map(({ ev, date, days }) => {
      const years = yearsLabel(ev, date);
      const emoji = ev.kind === "yearly" ? (ev.isBirthday ? "🎂" : "🔁") : "📅";
      return {
        icon: `<span class="soon-emoji">${emoji}</span>`, days, date,
        name: ev.title + (ev.kind === "once" && ev.time ? ` · ${ev.time}` : "") + (years ? ` · ${years}` : ""),
      };
    }),
  ].sort((a, b) => a.days - b.days);
  if (!items.length) return "";
  return head("Próximos dias") + `<div class="soon-card">${items.map((i) => `
    <div class="soon-item">
      <span class="soon-icon">${i.icon}</span>
      <span class="soon-name">${escapeHtml(i.name)}</span>
      <span class="soon-when">${i.deadline ? "prazo " : ""}${relativeDayLabel(i.date)}</span>
    </div>`).join("")}</div>`;
}

function projectsHtml(state) {
  const active = state.projects.filter((p) => p.status === "active");
  if (!active.length) return "";
  return head("Projetos ativos") + `<div class="dash-projects">${active.map((p) => {
    const ptasks = state.tasks.filter((t) => t.projectId === p.id && t.status !== "archived");
    const prog = projectProgress(ptasks);
    const next = nextAction(ptasks);
    return `
      <button class="dash-proj soon-btn" data-act="projects">
        <span class="proj-color" style="background:${p.color}"></span>
        <span class="dash-proj-main">
          <span class="dash-proj-name"><span class="dash-proj-title">${escapeHtml(p.name)}</span>${staleDays(p, ptasks) ? `<span class="proj-stale">parado</span>` : ""}</span>
          ${next ? `<span class="dash-proj-next">${escapeHtml(next.title)}</span>` : ""}
        </span>
        <span class="bar bar-sm"><span class="bar-fill" style="display:block;width:${prog.pct}%;background:${p.color}"></span></span>
        <span class="dash-proj-count">${prog.done}/${prog.total}</span>
      </button>`;
  }).join("")}</div>`;
}

/* ---------- Céu ---------- */
function skyHtml(date, W, log, colors, isNew, total) {
  const s = skyAt(hourOf(date));
  const H = SKY_H;
  // O arco começa à direita do relógio, para nunca passar por trás dele.
  const inset = isWide() ? Math.max(32, W / 2 - 580) : 0; // igual ao --inset do CSS
  const x0 = Math.max(W * 0.3, inset ? inset + 200 : 125), x1 = W * 0.94;
  const arc = (t) => [(x0 + x1) / 2 - ((x1 - x0) / 2) * Math.cos(Math.PI * t), 170 - 80 * Math.sin(Math.PI * t)].map((n) => n.toFixed(1));
  const [sx, sy] = arc(s.sunAt);
  const [mx, my] = arc(s.moonAt);
  const w = (f) => (W * f).toFixed(1);
  const far = lightSpots(12, W).map((p) => ({ x: W - p.x, y: p.y - 8 })).filter((p) => p.x > inset + 175 || p.y > 140).map((p, i) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${i % 3 ? 0.9 : 1.2}"/>`).join("");

  const spots = lightSpots(log.length, W, inset + 190, inset && inset + 160);
  const lights = log.map((l, i) => ({ ...spots[i], id: l.id, c: colors[l.refId] || TASK_LIGHT })).filter((l) => l.x);
  const path = [...lights].sort((a, b) => a.x - b.x).map((l) => `${l.x.toFixed(1)} ${l.y.toFixed(1)}`).join("L");

  const hhmm = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return `
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-hidden="true" style="background:linear-gradient(${s.top},${s.horizon} 80%)">
      <g fill="#fff" opacity="${(s.night * 0.8).toFixed(2)}">${far}</g>
      ${s.day ? `<g opacity="${s.day.toFixed(2)}"><circle cx="${sx}" cy="${sy}" r="38" fill="${s.sun}" fill-opacity=".2"/><circle cx="${sx}" cy="${sy}" r="20" fill="${s.sun}"/></g>` : ""}
      ${s.night ? `<g opacity="${s.night.toFixed(2)}"><circle cx="${mx}" cy="${my}" r="26" fill="#e9ecff" fill-opacity=".14"/><circle cx="${mx}" cy="${my}" r="14" fill="#e9ecff"/></g>` : ""}
      <path d="M0 178C${w(0.15)} 146 ${w(0.29)} 142 ${w(0.43)} 172C${w(0.55)} 140 ${w(0.72)} 132 ${W} 168V${H}H0Z" fill="${s.back}"/>
      <path d="M0 190C${w(0.2)} 166 ${w(0.41)} 172 ${w(0.58)} 180C${w(0.75)} 166 ${w(0.87)} 168 ${W} 178V${H}H0Z" fill="${s.front}"/>
      <path d="M0 290C${w(0.25)} 272 ${w(0.6)} 294 ${W} 284V${H}H0Z" fill="var(--bg)"/>
      ${lights.length > 1 ? `<path d="M${path}" fill="none" stroke="#fff" opacity="${(0.25 + s.night * 0.35).toFixed(2)}"/>` : ""}
      ${lights.map((l) => `<g class="${isNew(l.id) ? "light-new" : ""}"><circle cx="${l.x.toFixed(1)}" cy="${l.y.toFixed(1)}" r="9" fill="${l.c}" fill-opacity=".45"/><circle cx="${l.x.toFixed(1)}" cy="${l.y.toFixed(1)}" r="3.6" fill="#fff"/></g>`).join("")}
    </svg>
    <div class="sky-text"><span class="sky-clock">${hhmm}</span>${total ? `<span class="sky-count">${plural(total, "feita", "feitas")} hoje</span>` : ""}</div>`;
}
