// modules/log-data.js
// Registro do que aconteceu: concluído e adiado.
// Coleção: users/{uid}/log/{id}
//   { type: 'done'|'snooze', kind: 'task'|'routine',
//     refId, title, day, from, to, reason, createdAt }
//
// Por que existe: tarefas guardam só o estado atual. Ao adiar, a data antiga
// sumia; ao excluir, a conclusão sumia junto. Aqui o histórico permanece, e
// uma única consulta por dia devolve tudo o que foi feito.
//
// Sempre gravado no MESMO batch da ação: ou entram os dois, ou nenhum.

import { doc, serverTimestamp, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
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

export function logMove(batch, uid, { kind, refId, title, day, from = null, to = null, reason = null }) {
  batch.set(doc(userCol(uid, "log")), {
    type: "snooze", kind, refId, title: title || "", day, from, to, reason,
    createdAt: serverTimestamp(),
  });
}

// Concluídos de um dia, na ordem em que aconteceram (as luzes do céu).
export function watchDayLog(uid, day, callback) {
  const at = (l) => l.createdAt?.toMillis?.() ?? Infinity; // ainda sem hora do servidor
  return onSnapshot(query(userCol(uid, "log"), where("day", "==", day)), (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((l) => l.type === "done")
      .sort((a, b) => at(a) - at(b) || a.id.localeCompare(b.id)));
  });
}
