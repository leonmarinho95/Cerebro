// sw.js — Service worker mínimo (app shell cache).
// Estratégia: cache-first para os arquivos estáticos locais do app.
// O SDK do Firebase e as fontes vêm de CDN e são tratados pela rede/cache do
// navegador; a persistência de dados do Firestore já é offline-first.

const CACHE = "cerebro-shell-v34";
const SHELL = [
  "./index.html",
  "./css/app.css",
  "./css/desktop.css",
  "./manifest.json",
  "./js/main.js",
  "./js/router.js",
  "./js/auth.js",
  "./js/firebase.js",
  "./js/firebase-config.js",
  "./js/lib/dates.js",
  "./js/lib/util.js",
  "./js/lib/icons.js",
  "./js/lib/screen.js",
  "./js/lib/ui.js",
  "./js/lib/theme.js",
  "./js/modules/routines-logic.js",
  "./js/modules/routines-data.js",
  "./js/modules/routines.js",
  "./js/modules/tasks-logic.js",
  "./js/modules/tasks-data.js",
  "./js/modules/tasks.js",
  "./js/modules/capture.js",
  "./js/modules/dashboard.js",
  "./js/modules/projects-logic.js",
  "./js/modules/projects-data.js",
  "./js/modules/projects.js",
  "./js/modules/more.js",
  "./js/modules/notes-data.js",
  "./js/modules/notes.js",
  "./js/modules/tags.js",
  "./js/modules/search.js",
  "./js/modules/events-logic.js",
  "./js/modules/events-data.js",
  "./js/modules/events.js",
  "./js/modules/log-data.js",
  "./js/modules/snooze.js",
  "./js/modules/deadlines-logic.js",
  "./js/modules/today-logic.js",
  "./js/modules/days-data.js",
  "./js/modules/quotes.js",
  "./js/modules/quotes-data.js",
  "./js/modules/quotes-logic.js",
  "./js/modules/reading.js",
  "./js/modules/reading-data.js",
  "./js/modules/reading-logic.js",
  "./js/modules/apps.js",
  "./js/modules/apps-config.js",
  "./js/modules/apps-data.js",
  "./js/modules/apps-logic.js",
  "./js/modules/deadlines.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.allSettled(SHELL.map((url) => c.add(url))))
      .then(() => self.skipWaiting())
  );
});

// Apaga só as versões antigas DESTE app. Os outros apps ficam no mesmo
// endereço (github.io) e dividem o armazenamento: não mexer nos deles.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("cerebro-") && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Só intercepta requisições same-origin (arquivos locais do app).
  if (url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request))
  );
});
