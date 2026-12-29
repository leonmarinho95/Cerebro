// modules/capture.js
// Captura rápida universal. Acessível pelo botão (+) de qualquer tela.
//
// Cria uma TAREFA por padrão (decisão fechada). Com o módulo de Conhecimento
// disponível, agora também permite classificar como NOTA. Ao escolher Nota,
// o seletor de vencimento (que só faz sentido para tarefa) é ocultado.

import { createTask } from "./tasks-data.js";
import { createNote } from "./notes-data.js";
import { createEvent } from "./events-data.js";
import { createQuote } from "./quotes-data.js";
import { DEADLINE_LEADS, REPEATS, DEFAULT_DEADLINE_LEAD } from "./deadlines-logic.js";
import { chipField, wireChips } from "./deadlines.js";
import { DURATIONS } from "./tasks.js";
import { openModal, toast } from "../lib/ui.js";
import { todayKey, addDays } from "../lib/dates.js";

export function openCapture(uid, { onSaved } = {}) {
  const { close, overlay } = openModal(`
    <h2 class="modal-title">Capturar</h2>

    <div class="chip-row" id="cap-type" style="margin-bottom:12px">
      <button type="button" class="chip sel" data-type="task">Tarefa</button>
      <button type="button" class="chip" data-type="note">Nota</button>
      <button type="button" class="chip" data-type="event">Data</button>
      <button type="button" class="chip" data-type="quote">Frase</button>
    </div>

    <label class="field" id="cap-title-field" style="display:none;margin-bottom:12px">
      <input id="cap-title" type="text" placeholder="Título (opcional)" />
    </label>

    <label class="field" style="margin-bottom:12px">
      <textarea id="cap-text" rows="3" placeholder="Escreva qualquer coisa..." style="resize:none"></textarea>
    </label>

    <div class="field e-row2" id="cap-event-field" style="display:none">
      <label><span class="field-label">Dia</span><input id="cap-date" type="date" value="${todayKey()}" /></label>
      <label><span class="field-label">Hora (opcional)</span><input id="cap-time" type="time" /></label>
    </div>

    <div class="field e-row2" id="cap-quote-field" style="display:none">
      <label><span class="field-label">Autor (opcional)</span><input id="cap-by" type="text" /></label>
      <label><span class="field-label">Obra (opcional)</span><input id="cap-src" type="text" /></label>
    </div>

    <div class="field" id="cap-when-field">
      <span class="field-label">Vencimento</span>
      <div class="chip-row" id="cap-when">
        <button type="button" class="chip sel" data-when="none">Sem data</button>
        <button type="button" class="chip" data-when="today">Hoje</button>
        <button type="button" class="chip" data-when="tomorrow">Amanhã</button>
        <button type="button" class="chip" data-when="deadline">Prazo…</button>
      </div>
      <div id="cap-deadline-field" style="display:none;margin-top:14px">
        <label class="field"><span class="field-label">Vence em</span><input id="cap-dl-date" type="date" /></label>
        ${chipField("cap-lead", "Começar a avisar", DEADLINE_LEADS, DEFAULT_DEADLINE_LEAD)}
        ${chipField("cap-repeat", "Repete", REPEATS, "none")}
      </div>
      <span class="field-label" style="margin-top:14px">Quanto tempo leva (opcional)</span>
      <div class="chip-row" id="cap-dur">
        ${DURATIONS.map((n) => `<button type="button" class="chip" aria-pressed="false" data-n="${n}">${n} min</button>`).join("")}
      </div>
    </div>

    <div class="modal-actions">
      <span class="cap-hint" id="cap-hint">Vira uma tarefa</span>
      <div style="display:flex;gap:8px">
        <button class="btn-ghost" id="cap-cancel">Cancelar</button>
        <button class="btn-primary" id="cap-save">Salvar</button>
      </div>
    </div>
  `);

  let type = "task";
  let when = "none";
  let durationMin = null;
  let lead = DEFAULT_DEADLINE_LEAD;
  let repeat = "none";
  const textEl = overlay.querySelector("#cap-text");
  const whenField = overlay.querySelector("#cap-when-field");
  const titleField = overlay.querySelector("#cap-title-field");
  const titleEl = overlay.querySelector("#cap-title");
  const hintEl = overlay.querySelector("#cap-hint");
  const eventField = overlay.querySelector("#cap-event-field");
  const deadlineField = overlay.querySelector("#cap-deadline-field");
  wireChips(overlay.querySelector("#cap-lead"), (v) => { lead = +v; });
  wireChips(overlay.querySelector("#cap-repeat"), (v) => { repeat = v; });
  overlay.querySelector("#cap-dur").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    durationMin = durationMin === +b.dataset.n ? null : +b.dataset.n;
    overlay.querySelectorAll("#cap-dur .chip").forEach((c) => {
      c.classList.toggle("sel", +c.dataset.n === durationMin);
      c.setAttribute("aria-pressed", String(+c.dataset.n === durationMin));
    });
  });

  overlay.querySelector("#cap-type").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    type = b.dataset.type;
    overlay.querySelectorAll("#cap-type .chip").forEach((c) => c.classList.toggle("sel", c === b));
    const isNote = type === "note";
    const isEvent = type === "event";
    const isQuote = type === "quote";
    overlay.querySelector("#cap-quote-field").style.display = isQuote ? "" : "none";
    whenField.style.display = type === "task" ? "" : "none";  // vencimento só p/ tarefa
    eventField.style.display = isEvent ? "" : "none";          // dia/hora só p/ data
    titleField.style.display = isNote ? "" : "none";           // título só p/ nota
    textEl.placeholder = isNote ? "Escreva a nota..." : isQuote ? "Escreva ou cole a frase" : isEvent ? "O que acontece? Ex.: Dentista" : "Escreva qualquer coisa...";
    hintEl.textContent = isNote ? "Vira uma nota" : isQuote ? "Várias? Em Mais → Frases" : isEvent ? "Vira um compromisso (aniversário: em Mais → Datas)" : "Vira uma tarefa";
    (isNote ? titleEl : textEl).focus();
  });

  overlay.querySelector("#cap-when").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    when = b.dataset.when;
    deadlineField.style.display = when === "deadline" ? "" : "none";
    overlay.querySelectorAll("#cap-when .chip").forEach((c) => c.classList.toggle("sel", c === b));
  });

  function save() {
    const text = textEl.value.trim();
    if (!text) { textEl.focus(); toast("Escreva algo para capturar"); return; }
    let saving, done;
    if (type === "note") {
      saving = createNote(uid, { title: titleEl.value.trim(), body: text });
      done = "Nota criada";
    } else if (type === "event") {
      const date = overlay.querySelector("#cap-date").value;
      if (!date) { toast("Escolha o dia"); return; }
      const time = overlay.querySelector("#cap-time").value || null;
      saving = createEvent(uid, { kind: "once", title: text, date, time });
      done = "Compromisso criado";
    } else if (type === "quote") {
      const val = (id) => overlay.querySelector(id).value;
      saving = createQuote(uid, { text, by: val("#cap-by"), src: val("#cap-src") });
      done = "Frase guardada";
    } else {
      const task = { title: text, durationMin };
      if (when === "today") task.dueDate = todayKey();
      else if (when === "tomorrow") task.dueDate = addDays(todayKey(), 1);
      else if (when === "deadline") {
        const dueDate = overlay.querySelector("#cap-dl-date").value;
        if (!dueDate) { toast("Escolha o dia do vencimento"); return; }
        Object.assign(task, {
          dueDate, dueKind: "deadline", leadDays: lead, repeat,
          repeatFrom: repeat === "none" ? null : dueDate,
        });
      }
      saving = createTask(uid, task);
      done = "Tarefa criada";
    }
    // Não espera o servidor: sem internet a gravação fica na fila do aparelho
    // (antes a janela ficava aberta e um segundo toque duplicava o item).
    saving.catch((err) => { console.error(err); toast("Erro ao salvar"); });
    toast(done);
    close();
    onSaved?.();
  }

  overlay.querySelector("#cap-save").addEventListener("click", save);
  overlay.querySelector("#cap-cancel").addEventListener("click", close);
  textEl.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") save();
  });
}
