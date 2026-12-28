// modules/deadlines-data.js
// Camada de dados dos Prazos sobre o Firestore.
// Coleção: users/{uid}/deadlines/{id}
//   { title, step, date, leadDays, repeat, notes, active, lastResolvedDay,
//     searchText, createdAt, updatedAt }

import {
  addDoc, updateDoc, deleteDoc, query, where, onSnapshot, serverTimestamp, writeBatch,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { db } from "../firebase.js";
import { userCol, userDoc, normalizeSearch } from "../lib/util.js";
import { todayKey } from "../lib/dates.js";
import { logMove } from "./log-data.js";
import { DEFAULT_DEADLINE_LEAD } from "./deadlines-logic.js";

export function watchDeadlines(uid, callback) {
  const q = query(userCol(uid, "deadlines"), where("active", "==", true));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

function shape({ title, step = "", date, leadDays = DEFAULT_DEADLINE_LEAD, repeat = "none", notes = "" }) {
  return {
    title: title.trim(), step: step.trim(), date, leadDays, repeat, notes: notes.trim(),
    searchText: normalizeSearch(title, step, notes),
  };
}

export function createDeadline(uid, data) {
  return addDoc(userCol(uid, "deadlines"), {
    ...shape(data), active: true, lastResolvedDay: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
}

export function updateDeadline(uid, id, data) {
  return updateDoc(userDoc(uid, "deadlines", id), { ...shape(data), updatedAt: serverTimestamp() });
}

export function deleteDeadline(uid, id) {
  return deleteDoc(userDoc(uid, "deadlines", id));
}

// Resolve: com nextDate, o prazo segue para o próximo vencimento; sem, encerra.
export function resolveDeadline(uid, d, nextDate = null) {
  const day = todayKey();
  const batch = writeBatch(db);
  batch.update(userDoc(uid, "deadlines", d.id), {
    ...(nextDate ? { date: nextDate } : { active: false }),
    lastResolvedDay: day,
    updatedAt: serverTimestamp(),
  });
  logMove(batch, uid, { type: "resolve", kind: "deadline", refId: d.id, title: d.title, day, from: d.date, to: nextDate });
  return batch.commit();
}
