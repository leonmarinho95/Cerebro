// modules/capture.js
// Captura rápida universal. Acessível pelo botão (+) de qualquer tela.
//
// Cria uma TAREFA por padrão (decisão fechada). Com o módulo de Conhecimento
// disponível, agora também permite classificar como NOTA. Ao escolher Nota,
// o seletor de vencimento (que só faz sentido para tarefa) é ocultado.

import { createTask } from "./tasks-data.js";
import { createNote } from "./notes-data.js";
import { createEvent } from "./events-data.js";
import { openModal, toast } from "../lib/ui.js";
import { todayKey, addDays } from "../lib/dates.js";

export function openCapture(uid, { onSaved } = {}) {
  const { close, overlay } = openModal(`
    <h2 class="modal-title">Capturar</h2>

    <div class="chip-row" id="cap-type" style="margin-bottom:12px">
      <button type="button" class="chip sel" data-type="task">Tarefa</button>
      <button type="button" class="chip" data-type="note">Nota</button>
      <button type="button" class="chip" data-type="event">Data</button>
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

    <div class="field" id="cap-when-field">
      <span class="field-label">Vencimento</span>
      <div class="chip-row" id="cap-when">
        <button type="button" class="chip sel" data-when="none">Sem data</button>
        <button type="button" class="chip" data-when="today">Hoje</button>
        <button type="button" class="chip" data-when="tomorrow">Amanha</button>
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
  const textEl = overlay.querySelector("#cap-text");
  const whenField = overlay.querySelector("#cap-when-field");
  const titleField = overlay.querySelector("#cap-title-field");
  const titleEl = overlay.querySelector("#cap-title");
  const hintEl = overlay.querySelector("#cap-hint");
  const eventField = overlay.querySelector("#cap-event-field");

  overlay.querySelector("#cap-type").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    type = b.dataset.type;
    overlay.querySelectorAll("#cap-type .chip").forEach((c) => c.classList.toggle("sel", c === b));
    const isNote = type === "note";
    const isEvent = type === "event";
    whenField.style.display = type === "task" ? "" : "none";  // vencimento só p/ tarefa
    eventField.style.display = isEvent ? "" : "none";          // dia/hora só p/ data
    titleField.style.display = isNote ? "" : "none";           // título só p/ nota
    textEl.placeholder = isNote ? "Escreva a nota..." : isEvent ? "O que acontece? Ex.: Dentista" : "Escreva qualquer coisa...";
    hintEl.textContent = isNote ? "Vira uma nota" : isEvent ? "Vira um compromisso (aniversário: em Mais → Datas)" : "Vira uma tarefa";
    (isNote ? titleEl : textEl).focus();
  });

  overlay.querySelector("#cap-when").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    when = b.dataset.when;
    overlay.querySelectorAll("#cap-when .chip").forEach((c) => c.classList.toggle("sel", c === b));
  });

  async function save() {
    const text = textEl.value.trim();
    if (!text) { textEl.focus(); toast("Escreva algo para capturar"); return; }
    try {
      if (type === "note") {
        await createNote(uid, { title: titleEl.value.trim(), body: text });
        toast("Nota criada");
      } else if (type === "event") {
        const date = overlay.querySelector("#cap-date").value;
        if (!date) { toast("Escolha o dia"); return; }
        const time = overlay.querySelector("#cap-time").value || null;
        await createEvent(uid, { kind: "once", title: text, date, time });
        toast("Compromisso criado");
      } else {
        let dueDate = null;
        if (when === "today") dueDate = todayKey();
        else if (when === "tomorrow") dueDate = addDays(todayKey(), 1);
        await createTask(uid, { title: text, dueDate });
        toast("Tarefa criada");
      }
      close();
      onSaved?.();
    } catch (err) {
      console.error(err);
      toast("Erro ao salvar");
    }
  }

  overlay.querySelector("#cap-save").addEventListener("click", save);
  overlay.querySelector("#cap-cancel").addEventListener("click", close);
  textEl.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") save();
  });
}
