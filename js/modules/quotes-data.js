// modules/quotes-data.js
// Frases do usuário. Coleção: users/{uid}/quotes/{id}
//   { text, by, src, mean, practice, ask, active,
//     lastShown  'YYYY-MM-DD' do último dia em que apareceu, ou null (inédita)
//     order      desempate entre inéditas (menor primeiro)
//     bookId     livro de onde veio o trecho (Leitura), ou null
//     addedDay, createdAt, updatedAt }
// Lembrete: users/{uid}/settings/quotes { remindAfter: 'YYYY-MM-DD' }

import {
  addDoc, updateDoc, deleteDoc, setDoc, doc, onSnapshot, serverTimestamp, writeBatch,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { db } from "../firebase.js";
import { userCol, userDoc } from "../lib/util.js";
import { todayKey } from "../lib/dates.js";

// callback(lista, doCache): doCache = o servidor ainda não respondeu.
export function watchQuotes(uid, callback) {
  return onSnapshot(userCol(uid, "quotes"), { includeMetadataChanges: true }, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })), !!snap.metadata.fromCache);
  });
}

const shape = (q) => Object.fromEntries(
  ["text", "by", "src", "mean", "practice", "ask"].map((k) => [k, (q[k] || "").trim()]));

const fresh = (q, order) => ({
  ...shape(q), active: true, lastShown: null, order, addedDay: todayKey(),
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
});

// Avulsa: ordem negativa, passa à frente das outras inéditas (aparece amanhã).
export function createQuote(uid, q) {
  return addDoc(userCol(uid, "quotes"), { ...fresh(q, -Date.now()), bookId: q.bookId || null });
}

export function importQuotes(uid, list) {
  const batch = writeBatch(db);
  const start = Date.now();
  list.forEach((q, i) => batch.set(doc(userCol(uid, "quotes")), fresh(q, start + i)));
  return batch.commit();
}

export function updateQuote(uid, id, q) {
  return updateDoc(userDoc(uid, "quotes", id), { ...shape(q), updatedAt: serverTimestamp() });
}
export function setQuoteActive(uid, id, active) {
  return updateDoc(userDoc(uid, "quotes", id), { active, updatedAt: serverTimestamp() });
}
export function deleteQuote(uid, id) {
  return deleteDoc(userDoc(uid, "quotes", id));
}
export function markShown(uid, id, day) {
  return updateDoc(userDoc(uid, "quotes", id), { lastShown: day });
}

export function watchReminder(uid, callback) {
  return onSnapshot(userDoc(uid, "settings", "quotes"), (s) => callback(s.exists() ? s.data().remindAfter || null : null));
}
export function remindQuotesAfter(uid, day) {
  return setDoc(userDoc(uid, "settings", "quotes"), { remindAfter: day }, { merge: true });
}
