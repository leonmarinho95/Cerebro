// modules/events-data.js
// Camada de dados das Datas (compromissos e datas anuais) sobre o Firestore.
// Coleção: users/{uid}/events/{eventId}

import {
  addDoc, updateDoc, deleteDoc, query, where, onSnapshot, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { userCol, userDoc, normalizeSearch } from "../lib/util.js";
import { DEFAULT_LEAD } from "./events-logic.js";

// Observa as datas ativas em tempo real.
export function watchEvents(uid, callback) {
  const q = query(userCol(uid, "events"), where("active", "==", true));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

// Normaliza os campos conforme o tipo (once: date/time; yearly: month/day/year).
function shape(data) {
  const kind = data.kind === "yearly" ? "yearly" : "once";
  const base = {
    kind,
    title: (data.title || "").trim(),
    place: (data.place || "").trim(),
    notes: (data.notes || "").trim(),
    leadDays: Number.isFinite(data.leadDays) ? data.leadDays : DEFAULT_LEAD[kind],
  };
  if (kind === "once") {
    Object.assign(base, {
      date: data.date, time: data.time || null,
      month: null, day: null, year: null, isBirthday: false,
    });
  } else {
    Object.assign(base, {
      date: null, time: null,
      month: data.month, day: data.day, year: data.year || null,
      isBirthday: !!data.isBirthday,
    });
  }
  base.searchText = normalizeSearch(base.title, base.place, base.notes);
  return base;
}

export function createEvent(uid, data) {
  return addDoc(userCol(uid, "events"), {
    ...shape(data),
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export function updateEvent(uid, id, data) {
  return updateDoc(userDoc(uid, "events", id), { ...shape(data), updatedAt: serverTimestamp() });
}

export function deleteEvent(uid, id) {
  return deleteDoc(userDoc(uid, "events", id));
}
