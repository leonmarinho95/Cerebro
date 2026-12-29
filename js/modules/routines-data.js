// modules/routines-data.js
// Camada de dados das rotinas sobre o Firestore.
// Coleção: users/{uid}/routines/{routineId}
// Execuções: users/{uid}/routines/{routineId}/entries/{entryId}

import {
  addDoc, updateDoc, deleteDoc, getDocs, query, where, limit,
  onSnapshot, serverTimestamp, orderBy, writeBatch, doc,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { db } from "../firebase.js";
import { userCol, userDoc, userSubCol, normalizeSearch } from "../lib/util.js";
import { todayKey } from "../lib/dates.js";
import { logDone, unlog, logMove, doneRoutineLogId } from "./log-data.js";

// Observa todas as rotinas ativas em tempo real.
// callback recebe um array de rotinas { id, ...dados }.
export function watchRoutines(uid, callback) {
  const q = query(userCol(uid, "routines"), where("active", "==", true));
  return onSnapshot(q, (snap) => {
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(list);
  });
}

// Observa as rotinas ativas de um projeto específico.
export function watchProjectRoutines(uid, projectId, callback) {
  const q = query(
    userCol(uid, "routines"),
    where("active", "==", true),
    where("projectId", "==", projectId)
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

// Cria uma rotina nova. lastDoneDate começa null (devida hoje).
// projectId opcional: vincula a rotina a um projeto.
export function createRoutine(uid, { name, frequency, color = "#5a9bd4", tags = [], projectId = null, dueOverride = null }) {
  return addDoc(userCol(uid, "routines"), {
    name: name.trim(),
    frequency,                 // { unit, n }
    lastDoneDate: null,
    dueOverride,               // primeira ocorrência escolhida (opcional)
    entryType: "boolean",      // V1: só feito/não-feito; numeric/session na Fase 2
    unit: null,
    target: null,
    color,
    tags,
    projectId,                 // vínculo opcional a um projeto
    active: true,
    links: [],                 // reservado (Fase 3)
    searchText: normalizeSearch(name, ...tags),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export function updateRoutine(uid, id, patch) {
  const data = { ...patch, updatedAt: serverTimestamp() };
  if (patch.name !== undefined || patch.tags !== undefined) {
    data.searchText = normalizeSearch(patch.name ?? "", ...(patch.tags ?? []));
  }
  return updateDoc(userDoc(uid, "routines", id), data);
}

// Arquiva (não apaga) — preserva histórico e timeline futura.
export function archiveRoutine(uid, id) {
  return updateDoc(userDoc(uid, "routines", id), {
    active: false,
    updatedAt: serverTimestamp(),
  });
}

// Arquiva todas as rotinas ativas de um projeto (usado ao concluir o projeto).
// Retorna quantas foram arquivadas.
export async function archiveRoutinesByProject(uid, projectId) {
  const snap = await getDocs(query(
    userCol(uid, "routines"),
    where("active", "==", true),
    where("projectId", "==", projectId)
  ));
  if (snap.empty) return 0;
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.update(d.ref, { active: false, updatedAt: serverTimestamp() }));
  await batch.commit();
  return snap.size;
}

// Apaga em definitivo a rotina (entries ficam órfãs e somem com a rotina na UI).
export async function deleteRoutine(uid, id) {
  // Remove entries primeiro para não deixar lixo.
  const entriesSnap = await getDocs(userSubCol(uid, "routines", id, "entries"));
  await Promise.all(entriesSnap.docs.map((d) => deleteDoc(d.ref)));
  return deleteDoc(userDoc(uid, "routines", id));
}

// Marca a rotina como feita numa data (padrão: hoje).
// Grava uma entry e atualiza lastDoneDate -> recalcula a próxima ocorrência.
// Atrasos não acumulam: marcar parte sempre da data informada.
// Tudo em um batch: antes eram gravações em sequência e, sem internet, a
// segunda ficava esperando a primeira chegar ao servidor.
export function markRoutineDone(uid, routine, dateKey = todayKey(), note = null) {
  const batch = writeBatch(db);
  addRoutineDone(batch, uid, routine, dateKey, note);
  return batch.commit();
}

// A mesma marcação dentro de um batch de outro módulo (ex.: Leitura).
export function addRoutineDone(batch, uid, routine, dateKey, note = null) {
  batch.set(doc(userSubCol(uid, "routines", routine.id, "entries")), {
    date: dateKey,
    value: true,
    note: note || null,
    createdAt: serverTimestamp(),
  });
  batch.update(userDoc(uid, "routines", routine.id), {
    lastDoneDate: dateKey,
    dueOverride: null,         // execução real encerra qualquer adiamento
    updatedAt: serverTimestamp(),
  });
  logDone(batch, uid, doneRoutineLogId(routine.id, dateKey), {
    kind: "routine", refId: routine.id, title: routine.name, day: dateKey,
  });
}

// Desfaz a marcação de uma data: remove a entry daquela data e recalcula
// lastDoneDate para a execução anterior mais recente (ou null).
export async function undoRoutineDone(uid, routineId, dateKey) {
  const entriesRef = userSubCol(uid, "routines", routineId, "entries");
  const dupSnap = await getDocs(query(entriesRef, where("date", "==", dateKey)));
  // Recalcula lastDoneDate como a maior data restante (fora as que saem).
  const restSnap = await getDocs(query(entriesRef, orderBy("date", "desc"), limit(dupSnap.size + 1)));
  const rest = restSnap.docs.map((d) => d.data().date).filter((d) => d !== dateKey);
  const batch = writeBatch(db);
  dupSnap.docs.forEach((d) => batch.delete(d.ref));
  batch.update(userDoc(uid, "routines", routineId), {
    lastDoneDate: rest[0] || null,
    updatedAt: serverTimestamp(),
  });
  unlog(batch, uid, doneRoutineLogId(routineId, dateKey));
  await batch.commit();
}

// Carrega o histórico de execuções (datas), mais recente primeiro.
export async function loadEntries(uid, routineId, max = 60) {
  const snap = await getDocs(
    query(userSubCol(uid, "routines", routineId, "entries"), orderBy("date", "desc"), limit(max))
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Checa se já existe execução numa data (evita marcação dupla no mesmo dia).
export async function hasEntryOn(uid, routineId, dateKey) {
  const snap = await getDocs(
    query(userSubCol(uid, "routines", routineId, "entries"), where("date", "==", dateKey), limit(1))
  );
  return !snap.empty;
}

// Adia a próxima ocorrência para dateKey, sem registrar execução.
export function postponeRoutine(uid, routine, dateKey, reason = null) {
  const batch = writeBatch(db);
  batch.update(userDoc(uid, "routines", routine.id), {
    dueOverride: dateKey,
    updatedAt: serverTimestamp(),
  });
  logMove(batch, uid, {
    kind: "routine", refId: routine.id, title: routine.name, day: todayKey(),
    from: routine._status?.dueDate || null, to: dateKey, reason,
  });
  return batch.commit();
}

// Aplica vários adiamentos de uma vez (plan: [{ id, date }]).
export async function rescheduleRoutines(uid, plan) {
  if (!plan.length) return;
  const batch = writeBatch(db);
  plan.forEach(({ id, date }) =>
    batch.update(userDoc(uid, "routines", id), { dueOverride: date, updatedAt: serverTimestamp() })
  );
  await batch.commit();
}
