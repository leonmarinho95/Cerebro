// modules/deadlines.js
// Radar: um modo de VER as tarefas com prazo (não é um cadastro à parte).
// Aparece dentro da tela Tarefas, no seletor Lista | Radar.

import {
  deadlineItems, groupDeadlines, urgency, daysLabel, dateLabel, radarPoints, RINGS, RADAR_DAYS,
} from "./deadlines-logic.js";
import { escapeHtml } from "../lib/util.js";

const GROUPS = [["now", "Resolver agora"], ["prepare", "Preparar"], ["later", "Sem pressa"]];

let selectedId = null; // tarefa em foco, mantida durante a sessão

// actions: { done(task), edit(task) }
export function renderRadar(el, subEl, tasks, actions) {
  const items = deadlineItems(tasks);
  const late = items.filter((i) => i.days < 0).length;
  subEl.textContent = !items.length ? "" : late
    ? `${late} vencido${late > 1 ? "s" : ""} de ${items.length}`
    : `${items.length} prazo${items.length > 1 ? "s" : ""}, nenhum vencido`;

  if (!items.length) {
    el.innerHTML = `
      <div class="empty" style="margin-top:36px">
        <strong style="display:block;color:var(--text-soft);font-size:1.05rem;margin-bottom:6px">Nenhuma tarefa com prazo</strong>
        Renovar a CNH, pagar o seguro, marcar o exame. Dê uma data à tarefa e marque “Prazo” para ela aparecer aqui.
      </div>`;
    return;
  }
  const sel = items.find((i) => i.id === selectedId) || items[0];
  const g = groupDeadlines(items);

  el.innerHTML = radarHtml(items, sel) + focusCard(sel) + GROUPS.map(([k, label]) => g[k].length
    ? `<div class="section-title">${label}</div><div class="dl-list">${g[k].map((i) => rowHtml(i, sel)).join("")}</div>` : "").join("");

  el.querySelectorAll("[data-dl]").forEach((b) => b.addEventListener("click", () => {
    selectedId = b.dataset.dl;
    const fromList = b.classList.contains("dl-row");
    renderRadar(el, subEl, tasks, actions);
    // Vindo da lista, o cartão de ações pode estar fora da tela.
    if (fromList) el.querySelector(".dl-card").scrollIntoView({ block: "center", behavior: "smooth" });
  }));
  el.querySelector("#dl-do").addEventListener("click", () => actions.done(sel.task));
  el.querySelector("#dl-edit").addEventListener("click", () => actions.edit(sel.task));
}

function radarHtml(items, sel) {
  const C = 170, R = 150;
  const pct = (v) => ((v / 340) * 100).toFixed(2);
  const rings = [...RINGS].reverse().map(([, r]) => `<circle cx="${C}" cy="${C}" r="${R * r}" class="rd-ring"/>`).join("");
  const labels = RINGS.map(([, r, t]) => `<text x="${C}" y="${C + R * r + 13}" class="rd-label">${t}</text>`).join("");
  const dots = radarPoints(items, R).map((p) => `
    <button class="rd-dot u-${urgency(p.item.days)} ${p.item.id === sel.id ? "sel" : ""}" data-dl="${p.item.id}"
      style="left:${pct(C + p.x)}%;top:${pct(C + p.y)}%"
      aria-label="${escapeHtml(p.item.title)}, ${daysLabel(p.item.days)}"><span></span></button>`).join("");
  const far = items.filter((i) => i.days > RADAR_DAYS).length;
  return `
    <div class="radar"><svg viewBox="0 0 340 340" aria-hidden="true">${rings}<circle cx="${C}" cy="${C}" r="4" class="rd-me"/>${labels}</svg>${dots}</div>
    ${far ? `<p class="rd-far">${far} ${far > 1 ? "prazos" : "prazo"} além de 6 meses, só na lista</p>` : ""}`;
}

function focusCard(i) {
  const info = [`vence${i.days < 0 ? "u" : ""} ${dateLabel(i.date)}`];
  if (i.task.repeat === "year") info.push("todo ano");
  if (i.task.repeat === "month") info.push("todo mês");
  return `
    <div class="dl-card" aria-live="polite">
      <div class="dl-card-top"><h2>${escapeHtml(i.title)}</h2><span class="dl-days u-${urgency(i.days)}">${daysLabel(i.days)}</span></div>
      ${i.step ? `<p class="dl-step">${escapeHtml(i.step)}</p>` : ""}
      <p class="dl-info">${info.join(" · ")}</p>
      <div class="dl-actions">
        <button class="btn-primary" id="dl-do">Concluir</button>
        <button class="btn-ghost" id="dl-edit">Editar</button>
      </div>
    </div>`;
}

function rowHtml(i, sel) {
  const u = urgency(i.days);
  return `
    <button class="dl-row ${i.id === sel.id ? "sel" : ""}" data-dl="${i.id}">
      <span class="dl-dot u-${u}"></span>
      <span class="dl-main"><span class="dl-title">${escapeHtml(i.title)}</span>${i.step ? `<span class="dl-sub">${escapeHtml(i.step)}</span>` : ""}</span>
      <span class="dl-days u-${u}">${daysLabel(i.days)}</span>
    </button>`;
}

// ---- Campos "avisar" e "repete" (formulário da tarefa e captura) ----
export function chipField(id, label, options, value) {
  return `
    <div class="field"><span class="field-label" id="${id}-l">${label}</span>
      <div class="chip-row" id="${id}" role="group" aria-labelledby="${id}-l">
        ${options.map(([v, t]) => `<button type="button" class="chip ${v === value ? "sel" : ""}" aria-pressed="${v === value}" data-v="${v}">${t}</button>`).join("")}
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
