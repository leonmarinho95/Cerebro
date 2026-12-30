// modules/apps-data.js
// Conexão, somente leitura, com os outros apps. Este módulo não importa nenhuma
// função de gravação do Firestore, de propósito.
//
// Cada app tem o próprio Firebase, com login próprio: entra-se uma vez por
// aparelho. A sessão e a cópia local levam o uid do Cérebro no nome, então
// duas pessoas no mesmo aparelho não enxergam a conexão uma da outra.
// O que está ligado fica no localStorage, porque o login também é do aparelho.

import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, terminate, clearIndexedDbPersistence,
  collection, doc, getDoc, query, where, orderBy, limit, onSnapshot,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { APPS } from "./apps-config.js";
import { capitalRange, mondayOf } from "./apps-logic.js";
import { todayKey } from "../lib/dates.js";

/* ---------- O que está ligado neste aparelho ---------- */
const key = (uid) => `cerebro-apps:${uid}`;
export function linkedApps(uid) {
  try { return JSON.parse(localStorage.getItem(key(uid))) || {}; } catch { return {}; }
}
function save(uid, links) {
  try { localStorage.setItem(key(uid), JSON.stringify(links)); } catch { /* sem armazenamento: vale só agora */ }
  window.dispatchEvent(new Event("apps-changed")); // menu lateral
}
export function setShowValues(uid, id, values) {
  const links = linkedApps(uid);
  if (links[id]) save(uid, { ...links, [id]: { ...links[id], values } });
}

/* ---------- Conexões ---------- */
const open = new Map(); // `${id}-${uid}` -> { app, auth, db }
const last = new Map(); // último resumo recebido, para a tela abrir preenchida

function connection(uid, id) {
  const name = `${id}-${uid}`;
  if (!open.has(name)) {
    const app = initializeApp(APPS[id].config, name);
    open.set(name, {
      app, auth: getAuth(app),
      db: initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }),
    });
  }
  return open.get(name);
}
async function close(uid, id) {
  const name = `${id}-${uid}`;
  const c = connection(uid, id);
  open.delete(name);
  last.delete(name);
  await signOut(c.auth);
  await terminate(c.db);
  await clearIndexedDbPersistence(c.db).catch(() => {}); // aberta em outra aba
  await deleteApp(c.app);
}

const MESSAGES = {
  "auth/popup-closed-by-user": "A janela do Google foi fechada antes de concluir",
  "auth/cancelled-popup-request": "Entrada cancelada",
  "auth/popup-blocked": "O navegador bloqueou a janela do Google. Permita pop-ups para este site",
  "auth/network-request-failed": "Sem conexão com a internet",
  "permission-denied": "Esta conta não tem acesso a este app",
};

// Documento pequeno, só para testar o acesso logo após entrar.
const PROBE = {
  capital: (db, user) => doc(db, "usuarios", user, "config", "app"),
  garagem: (db) => doc(db, "config", "app"),
  gradus: (db, user) => doc(db, "users", user),
  monitor: (db) => doc(db, "site", "resumo"),
};

// Precisa ser chamada direto de um toque (senão o navegador barra a janela).
export async function connectApp(uid, id, email) {
  const { auth, db } = connection(uid, id);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters(email ? { login_hint: email } : { prompt: "select_account" });
  try {
    const { user } = await signInWithPopup(auth, provider);
    await getDoc(PROBE[id](db, user.uid)); // confere se a conta tem acesso
    save(uid, { ...linkedApps(uid), [id]: { values: false, email: user.email || "" } });
  } catch (err) {
    if (err?.code === "permission-denied") await close(uid, id).catch(console.error);
    throw new Error(MESSAGES[err?.code] || "Não foi possível conectar", { cause: err });
  }
}

export async function disconnectApp(uid, id) {
  const { [id]: _, ...rest } = linkedApps(uid);
  save(uid, rest);
  await close(uid, id);
}

// callback({ state: 'loading'|'signed-out'|'denied'|'ok', data })
export function watchApp(uid, id, callback) {
  const name = `${id}-${uid}`;
  const { auth, db } = connection(uid, id);
  let stops = [];
  const stopAll = () => { stops.forEach((s) => s()); stops = []; };
  callback(last.has(name) ? { state: "ok", data: last.get(name) } : { state: "loading" });

  const stopAuth = onAuthStateChanged(auth, (user) => {
    stopAll();
    if (!user) { last.delete(name); callback({ state: "signed-out" }); return; }
    const sources = SOURCES[id](db, user.uid);
    const data = {};
    for (const [field, ref] of Object.entries(sources)) {
      stops.push(onSnapshot(ref, (snap) => {
        data[field] = snap.docs ? snap.docs.map((d) => ({ id: d.id, ...d.data() })) : snap.exists() ? snap.data() : null;
        if (Object.keys(sources).every((f) => f in data)) { last.set(name, { ...data }); callback({ state: "ok", data: { ...data } }); }
      }, (err) => {
        console.error(`${APPS[id].name}:`, err);
        if (err.code === "permission-denied") { stopAll(); callback({ state: "denied" }); }
      }));
    }
  });
  return () => { stopAuth(); stopAll(); };
}

function capitalSources(db, user) {
  const col = (n) => collection(db, "usuarios", user, n);
  const cfg = (n) => doc(db, "usuarios", user, "config", n);
  const r = capitalRange();
  return {
    fixos: col("fixos"), app: cfg("app"), cartao: cfg("cartao"),
    // Só três meses de lançamentos: basta para a fatura e poupa leituras.
    gastos: query(col("gastos"), where("data", ">=", r.from), where("data", "<=", r.to)),
    ganhos: query(col("ganhos"), where("data", ">=", r.monthFrom), where("data", "<=", r.monthTo)),
  };
}
function gymSources(db, user) {
  const col = (n) => collection(db, "users", user, n);
  return {
    user: doc(db, "users", user),
    workouts: query(col("workouts"), where("active", "==", true)),
    sessions: query(col("sessions"), orderBy("date", "desc"), limit(20)),
    mind: query(col("mind"), where("date", ">=", mondayOf(todayKey()))),
  };
}
const SOURCES = {
  capital: capitalSources,
  garagem: (db) => ({ config: doc(db, "config", "app"), tarefas: collection(db, "tarefas") }),
  gradus: gymSources,
  monitor: (db) => ({ resumo: doc(db, "site", "resumo") }),
};
