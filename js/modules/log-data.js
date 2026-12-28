// modules/log-data.js
// Registro do que aconteceu: concluído, adiado e resolvido.
// Coleção: users/{uid}/log/{id}
//   { type: 'done'|'snooze'|'resolve', kind: 'task'|'routine'|'deadline',
//     refId, title, day, from, to, reason, createdAt }
//
// Por que existe: tarefas guardam só o estado atual. Ao adiar, a data antiga
// sumia; ao excluir, a conclusão sumia junto. Aqui o histórico permanece, e
// uma única consulta por dia devolve tudo o que foi feito.
//
// Sempre gravado no MESMO batch da ação: ou entram os dois, ou nenhum.

import { doc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { userCol, userDoc } from "../lib/util.js";

// Ids fixos para conclusões: concluir duas vezes não duplica, reabrir apaga.
export const doneTaskLogId = (taskId) => `done_task_${taskId}`;
export const doneRoutineLogId = (routineId, day) => `done_routine_${routineId}_${day}`;

export function logDone(batch, uid, id, { kind, refId, title, day }) {
  batch.set(userDoc(uid, "log", id), {
    type: "done", kind, refId, title: title || "", day,
    from: null, to: null, reason: null, createdAt: serverTimestamp(),
  });
}

export function unlog(batch, uid, id) {
  batch.delete(userDoc(uid, "log", id));
}

export function logMove(batch, uid, { type = "snooze", kind, refId, title, day, from = null, to = null, reason = null }) {
  batch.set(doc(userCol(uid, "log")), {
    type, kind, refId, title: title || "", day, from, to, reason,
    createdAt: serverTimestamp(),
  });
}
