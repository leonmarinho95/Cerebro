// modules/reading-data.js
// Leitura sobre o Firestore.
//   users/{uid}/books/{id}  { title, author, unit 'page'|'chapter', total,
//     current, status 'open'|'done', lastReadDay, finishedDay,
//     today { day, from, prevDay, marked }  estado antes da leitura de hoje }
//   users/{uid}/books/{id}/sessions/{YYYY-MM-DD}  { day, from, to }
//   users/{uid}/settings/reading  { currentId, routineId, cue }
// Trechos guardados são frases (coleção quotes) com bookId.

import {
  getDocs, setDoc, updateDoc, query, orderBy, limit, onSnapshot, serverTimestamp, writeBatch, doc,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { db } from "../firebase.js";
import { userCol, userDoc, userSubCol } from "../lib/util.js";
import { todayKey } from "../lib/dates.js";
import { logDone, unlog } from "./log-data.js";
import { addRoutineDone, undoRoutineDone } from "./routines-data.js";

const settingsRef = (uid) => userDoc(uid, "settings", "reading");
const sessionRef = (uid, bookId, day) => doc(userSubCol(uid, "books", bookId, "sessions"), day);
const bookLogId = (bookId, day) => `done_book_${bookId}_${day}`;

export function watchBooks(uid, callback) {
  return onSnapshot(userCol(uid, "books"), (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}
export function watchReadingSettings(uid, callback) {
  return onSnapshot(settingsRef(uid), (s) => callback(s.exists() ? s.data() : {}));
}
export function watchSessions(uid, bookId, callback) {
  const q = query(userSubCol(uid, "books", bookId, "sessions"), orderBy("day", "desc"), limit(30));
  return onSnapshot(q, (snap) => callback(snap.docs.map((d) => d.data())));
}
export function saveReadingSettings(uid, patch) {
  return setDoc(settingsRef(uid), patch, { merge: true });
}

const shape = ({ title, author = "", unit, total, current }) => ({
  title: title.trim(), author: author.trim(), unit, total, current,
});

// Livro novo já entra como o atual. settings: ajustes a gravar junto.
export function createBook(uid, data, settings = {}) {
  const ref = doc(userCol(uid, "books"));
  const batch = writeBatch(db);
  batch.set(ref, {
    ...shape(data), status: "open", lastReadDay: null, finishedDay: null, today: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  batch.set(settingsRef(uid), { ...settings, currentId: ref.id }, { merge: true });
  return batch.commit();
}
export function updateBook(uid, id, data) {
  return updateDoc(userDoc(uid, "books", id), { ...shape(data), updatedAt: serverTimestamp() });
}
export function makeCurrent(uid, id) {
  const batch = writeBatch(db);
  batch.update(userDoc(uid, "books", id), { status: "open", finishedDay: null, updatedAt: serverTimestamp() });
  batch.set(settingsRef(uid), { currentId: id }, { merge: true });
  return batch.commit();
}
export async function deleteBook(uid, id) {
  const snap = await getDocs(userSubCol(uid, "books", id, "sessions"));
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(userDoc(uid, "books", id));
  await batch.commit();
}

// Registra a leitura de hoje. to = até onde foi (igual ao atual em "só um
// pouco"). Marca a rotina ligada, se houver: uma leitura, uma luz no céu.
export function saveReading(uid, book, to, routine = null) {
  const day = todayKey();
  const again = book.today?.day === day;
  const from = again ? book.today.from : book.current;
  const mark = !!routine && routine.lastDoneDate !== day;
  const done = to >= book.total;
  const batch = writeBatch(db);
  batch.update(userDoc(uid, "books", book.id), {
    current: to, lastReadDay: day,
    today: {
      day, from,
      prevDay: again ? book.today.prevDay : book.lastReadDay || null,
      marked: mark || (again && !!book.today.marked),
    },
    ...(done ? { status: "done", finishedDay: day } : {}),
    updatedAt: serverTimestamp(),
  });
  batch.set(sessionRef(uid, book.id, day), { day, from, to });
  if (mark) addRoutineDone(batch, uid, routine, day);
  else if (!routine) logDone(batch, uid, bookLogId(book.id, day), { kind: "book", refId: book.id, title: book.title, day });
  if (done) batch.set(settingsRef(uid), { currentId: null }, { merge: true });
  return { done, saved: batch.commit() };
}

// Volta ao ponto em que o livro estava antes da leitura de hoje.
export async function undoReading(uid, book, routine = null) {
  const { day, from, prevDay, marked } = book.today;
  const batch = writeBatch(db);
  batch.update(userDoc(uid, "books", book.id), {
    current: from, lastReadDay: prevDay || null, today: null, status: "open", finishedDay: null,
    updatedAt: serverTimestamp(),
  });
  batch.delete(sessionRef(uid, book.id, day));
  unlog(batch, uid, bookLogId(book.id, day));
  if (book.status === "done") batch.set(settingsRef(uid), { currentId: book.id }, { merge: true });
  const saved = batch.commit();
  if (marked && routine) await undoRoutineDone(uid, routine.id, day);
  return saved;
}
