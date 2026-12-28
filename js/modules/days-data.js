// modules/days-data.js
// Uma linha opcional por dia. Coleção: users/{uid}/days/{YYYY-MM-DD}
//   { line, updatedAt }

import { onSnapshot, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { userDoc } from "../lib/util.js";

export function watchDay(uid, day, callback) {
  return onSnapshot(userDoc(uid, "days", day), (s) => callback(s.exists() ? s.data() : {}));
}

export function saveDayLine(uid, day, line) {
  return setDoc(userDoc(uid, "days", day), { line: line.trim(), updatedAt: serverTimestamp() }, { merge: true });
}
