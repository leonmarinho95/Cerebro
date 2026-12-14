// modules/tasks-data.js
// Camada de dados das tarefas sobre o Firestore.
// Coleção: users/{uid}/tasks/{taskId}
//
// Decisões fechadas refletidas aqui:
//  - Tarefas podem existir SEM data (dueDate null).
//  - Concluir muda status para 'done' e grava completedAt.
//  - Campos reservados (priority, recurrence, checklist, links) já existem
//    para a estrutura futura, mas não são usados na UI da V1.

import {
  addDoc, updateDoc, deleteDoc, query, where, onSnapshot, serverTimestamp,
  writeBatch, Timestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { db } from "../firebase.js";
import { userCol, userDoc, normalizeSearch } from "../lib/util.js";
import { addDays, todayKey, fromDayKey } from "../lib/dates.js";

// Observa todas as tarefas não-arquivadas em tempo real.
// Traz abertas e concluídas (a UI separa); exclui apenas arquivadas.
export function watchTasks(uid, callback) {
  const q = query(userCol(uid, "tasks"), where("status", "in", ["open", "done"]));
  return onSnapshot(q, (snap) => {
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(list);
  });
}

// Observa as tarefas de um projeto específico (abertas e concluídas).
export function watchProjectTasks(uid, projectId, callback) {
  const q = query(userCol(uid, "tasks"), where("projectId", "==", projectId));
  return onSnapshot(q, (snap) => {
    const list = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((t) => t.status !== "archived");
    callback(list);
  });
}

// Cria uma tarefa. dueDate opcional ('YYYY-MM-DD' ou null).
// projectId opcional (usado a partir da fatia de Projetos).
export function createTask(uid, { title, dueDate = null, dueKind = "target", projectId = null, tags = [], checklist = [] }) {
  return addDoc(userCol(uid, "tasks"), {
    title: title.trim(),
    description: "",
    dueDate,
    dueKind,              // 'target' (meta, padrão) | 'deadline' (prazo)
    dueTime: null,        // reservado (lembretes, Fase 3)
    priority: null,       // reservado
    status: "open",
    recurrence: null,     // reservado
    projectId,
    checklist,
    tags,
    links: [],            // reservado (Fase 3)
    // order: posição manual dentro de um projeto. Inicia com o tempo atual
    // (ms), o que preserva a ordem de criação até o usuário reordenar.
    order: Date.now(),
    searchText: normalizeSearch(title, ...tags),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: null,
  });
}

export function updateTask(uid, id, patch) {
  const data = { ...patch, updatedAt: serverTimestamp() };
  if (patch.title !== undefined || patch.tags !== undefined) {
    data.searchText = normalizeSearch(patch.title ?? "", ...(patch.tags ?? []));
  }
  return updateDoc(userDoc(uid, "tasks", id), data);
}

// Conclui / reabre uma tarefa.
export function setTaskDone(uid, id, done) {
  return updateDoc(userDoc(uid, "tasks", id), {
    status: done ? "done" : "open",
    completedAt: done ? serverTimestamp() : null,
    updatedAt: serverTimestamp(),
  });
}

// Conclui uma tarefa registrando a conclusão numa data específica (dayKey).
// Útil quando o usuário esqueceu de marcar no dia certo. completedAt recebe
// meio-dia daquela data (evita ambiguidade de fuso perto da meia-noite).
export function setTaskDoneOnDate(uid, id, dayKey) {
  const d = fromDayKey(dayKey);
  d.setHours(12, 0, 0, 0);
  return updateDoc(userDoc(uid, "tasks", id), {
    status: "done",
    completedAt: Timestamp.fromDate(d),
    updatedAt: serverTimestamp(),
  });
}

// Atualiza a lista interna (checklist) de uma tarefa.
// items: array de { text, done }.
export function updateChecklist(uid, id, items) {
  return updateDoc(userDoc(uid, "tasks", id), {
    checklist: items,
    updatedAt: serverTimestamp(),
  });
}

// Adia para amanhã (ou define hoje se não tinha data).
export function snoozeTask(uid, task) {
  const base = task.dueDate || todayKey();
  return updateDoc(userDoc(uid, "tasks", task.id), {
    dueDate: addDays(base, 1),
    updatedAt: serverTimestamp(),
  });
}

export function archiveTask(uid, id) {
  return updateDoc(userDoc(uid, "tasks", id), {
    status: "archived",
    updatedAt: serverTimestamp(),
  });
}

export function deleteTask(uid, id) {
  return deleteDoc(userDoc(uid, "tasks", id));
}

// Troca a posição entre duas tarefas — base dos botões subir/descer.
// Recebe os valores de order EFETIVOS (já resolvidos pelo chamador, com
// fallback), garantindo que nunca se grave undefined (o Firestore rejeita).
// Um único batch torna a troca atômica.
export function swapTaskOrder(uid, idA, orderA, idB, orderB) {
  const batch = writeBatch(db);
  batch.update(userDoc(uid, "tasks", idA), { order: orderB, updatedAt: serverTimestamp() });
  batch.update(userDoc(uid, "tasks", idB), { order: orderA, updatedAt: serverTimestamp() });
  return batch.commit();
}

// Arquiva várias tarefas de uma vez (some da vista, preserva histórico).
// Usa batch: 1 commit para até 500 operações. Barato e atômico.
export function archiveTasksBatch(uid, ids) {
  const batch = writeBatch(db);
  ids.forEach((id) => {
    batch.update(userDoc(uid, "tasks", id), { status: "archived", updatedAt: serverTimestamp() });
  });
  return batch.commit();
}
