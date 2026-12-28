// modules/snooze.js
// Janela "Adiar", usada por tarefas e rotinas em qualquer tela.
// Um toque no dia já adia. O motivo é opcional e fica no registro (log).

import { openModal, toast } from "../lib/ui.js";
import { escapeHtml } from "../lib/util.js";
import { todayKey, addDays, fromDayKey, formatHeaderDate } from "../lib/dates.js";
import { snoozeTask } from "./tasks-data.js";
import { postponeRoutine } from "./routines-data.js";

const REASONS = ["Sem tempo", "Depende de alguém", "Não é prioridade"];

// Próximo dia da semana (0 = domingo), sempre depois de amanhã.
function nextWeekday(today, weekday) {
  let d = addDays(today, 2);
  while (fromDayKey(d).getDay() !== weekday) d = addDays(d, 1);
  return d;
}

export function openSnooze(uid, kind, item) {
  const today = todayKey();
  const options = [
    ["Amanhã", addDays(today, 1)],
    ["Sábado", nextWeekday(today, 6)],
    ["Segunda", nextWeekday(today, 1)],
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const title = kind === "task" ? item.title : item.name;

  const { close, overlay } = openModal(`
    <h2 class="modal-title" style="margin-bottom:4px">Adiar para quando?</h2>
    <p class="snz-what">${escapeHtml(title)}</p>
    <div class="snz-days">
      ${options.map(([label, day]) => `
        <button type="button" class="snz-day" data-day="${day}">
          <strong>${label}</strong><span>${formatHeaderDate(fromDayKey(day)).split(", ")[1]}</span>
        </button>`).join("")}
    </div>
    <div class="field" style="margin-top:14px">
      <label class="field-label" for="snz-date">Outra data</label>
      <div class="checklist-add-row" style="margin-top:0">
        <input id="snz-date" type="date" min="${addDays(today, 1)}" />
        <button type="button" class="btn-primary" id="snz-ok">Adiar</button>
      </div>
    </div>
    <div class="field" style="margin-bottom:0">
      <span class="field-label">Motivo (se quiser, antes de escolher o dia)</span>
      <div class="chip-row" id="snz-why">
        ${REASONS.map((r) => `<button type="button" class="chip" aria-pressed="false">${r}</button>`).join("")}
      </div>
    </div>
    <div class="modal-actions"><span></span><button class="btn-ghost" id="snz-cancel">Cancelar</button></div>
  `);

  let reason = null;
  overlay.querySelector("#snz-why").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    reason = reason === b.textContent ? null : b.textContent;
    overlay.querySelectorAll("#snz-why .chip").forEach((c) => {
      const on = c.textContent === reason;
      c.classList.toggle("sel", on);
      c.setAttribute("aria-pressed", String(on));
    });
  });

  function go(day) {
    // Não espera o servidor: offline a gravação fica na fila do Firestore.
    const save = kind === "task" ? snoozeTask(uid, item, day, reason) : postponeRoutine(uid, item, day, reason);
    save.catch((err) => { console.error(err); toast("Não foi possível adiar"); });
    close();
    toast(`Adiada para ${day === addDays(today, 1) ? "amanhã" : formatHeaderDate(fromDayKey(day))}`);
  }
  overlay.querySelectorAll(".snz-day").forEach((b) => b.addEventListener("click", () => go(b.dataset.day)));
  overlay.querySelector("#snz-ok").addEventListener("click", () => {
    const day = overlay.querySelector("#snz-date").value;
    if (!day || day <= today) { toast("Escolha um dia a partir de amanhã"); return; }
    go(day);
  });
  overlay.querySelector("#snz-cancel").addEventListener("click", close);
}
