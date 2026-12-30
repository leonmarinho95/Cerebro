// main.js
// Ponto de entrada. Fluxo:
//  1. Observa o estado de autenticação.
//  2. Sem usuário → tela de login (Google Sign-In).
//  3. Com usuário → garante users/{uid}, monta o shell (topbar + view + barra
//     inferior), registra as rotas e inicia o roteador.
//
// Nesta fatia (Fundação), as telas dos módulos são placeholders. As fases
// seguintes (Rotinas, Tarefas, Dashboard, Projetos, Conhecimento, Tags)
// substituem cada render() pelo módulo real, sem alterar este shell.

import { onAuth, signIn, signOutUser, ensureUserDoc, completeRedirectSignIn } from "./auth.js";
import { registerRoute, setContext, startRouter, navigate } from "./router.js";
import { icons } from "./lib/icons.js";
import { initTheme } from "./lib/theme.js";
import { formatHeaderDate } from "./lib/dates.js";
import { renderRoutines } from "./modules/routines.js";
import { renderTasks } from "./modules/tasks.js";
import { openCapture } from "./modules/capture.js";
import { renderDashboard } from "./modules/dashboard.js";
import { renderProjects } from "./modules/projects.js";
import { renderMore } from "./modules/more.js";
import { renderNotes } from "./modules/notes.js";
import { renderTags } from "./modules/tags.js";
import { renderEvents } from "./modules/events.js";
import { renderQuotes } from "./modules/quotes.js";
import { renderReading } from "./modules/reading.js";
import { renderApps } from "./modules/apps.js";
import { openSearch } from "./modules/search.js";
import { APPS } from "./modules/apps-config.js";
import { linkedApps } from "./modules/apps-data.js";
import { WIDE } from "./lib/screen.js";

const appEl = document.getElementById("app");

initTheme();

// Registra o service worker (PWA offline). Falha silenciosa em dev/file://.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

/* ---------- Tela de login ---------- */
function renderAuthGate() {
  appEl.classList.remove("shell");
  appEl.innerHTML = `
    <div class="auth-screen">
      <div class="auth-logo">Cére<span>bro</span></div>
      <p class="auth-tagline">Seu painel pessoal de rotinas, tarefas e projetos. Um lugar só.</p>
      <button id="signin" class="btn-primary">${icons.google} Entrar com Google</button>
    </div>
  `;
  document.getElementById("signin").addEventListener("click", async () => {
    try {
      await signIn();
    } catch (err) {
      console.error("Falha no login:", err);
      alert("Não foi possível entrar. Tente novamente.");
    }
  });
}

/* ---------- Shell autenticado ---------- */
// Itens que só existem no menu lateral (tela larga). No celular, ficam em "Mais".
const sideTab = (route, icon, label) =>
  `<button class="tab side-only" data-route="${route}">${icon}<span>${label}</span></button>`;

function renderShell(ctx) {
  appEl.classList.add("shell");
  appEl.innerHTML = `
    <header class="topbar">
      <h1 id="topbar-title">Hoje</h1>
      <div style="display:flex;align-items:center;gap:8px">
        <span class="topbar-date">${formatHeaderDate()}</span>
        <button class="icon-btn" id="btn-search" aria-label="Buscar" title="Buscar (tecla /)">${icons.search}</button>
      </div>
    </header>

    <main id="view" class="view"></main>

    <nav class="bottombar" aria-label="Navegação principal">
      <div class="side-only side-brand" aria-hidden="true"><div>Cére<span>bro</span></div></div>
      <button class="tab" data-route="/hoje">${icons.hoje}<span>Hoje</span></button>
      <button class="tab" data-route="/rotinas">${icons.rotinas}<span>Rotinas</span></button>
      <button class="tab capture" aria-label="Capturar">
        <span class="capture-btn" id="btn-capture">${icons.plus}<span class="side-only">Capturar</span><kbd class="key">N</kbd></span>
      </button>
      <button class="tab" data-route="/tarefas">${icons.tarefas}<span>Tarefas</span></button>
      ${sideTab("/projetos", icons.folder, "Projetos")}
      ${sideTab("/datas", icons.hoje, "Datas")}
      ${sideTab("/conhecimento", icons.book, "Conhecimento")}
      ${sideTab("/leitura", icons.bookmark, "Leitura")}
      ${sideTab("/frases", icons.quote, "Frases")}
      ${sideTab("/tags", icons.tag, "Tags")}
      ${sideTab("/apps", icons.grid, "Outros apps")}
      <button class="tab" data-route="/mais">${icons.mais}<span>Mais</span></button>
      <div class="side-links" id="side-links"></div>
    </nav>
  `;

  // Navegação das abas
  appEl.querySelectorAll(".tab[data-route]").forEach((tab) => {
    tab.addEventListener("click", () => navigate(tab.dataset.route));
  });

  // Captura rápida — cria uma tarefa por padrão
  document.getElementById("btn-capture").addEventListener("click", () => {
    capture(ctx.uid);
  });

  // Atalhos dos apps conectados neste aparelho (menu lateral).
  const paintLinks = () => {
    const ids = Object.keys(linkedApps(ctx.uid)).filter((id) => APPS[id]);
    document.getElementById("side-links").innerHTML = ids.length ? `<p class="side-only side-title">Abrir</p>${ids.map((id) =>
      `<a class="tab side-only" href="${APPS[id].href}" target="_blank" rel="noopener">${icons.external}<span>${APPS[id].name}</span></a>`).join("")}` : "";
  };
  paintLinks();
  window.addEventListener("apps-changed", paintLinks);

  // Busca global — abre o overlay de busca transversal
  document.getElementById("btn-search").addEventListener("click", () => {
    openSearch(ctx.uid);
  });
}

/* ---------- Placeholders de rota (substituídos nas próximas fases) ---------- */
function placeholder(label, note) {
  return (container) => {
    container.innerHTML = `
      <div class="empty" style="margin-top:40px">
        <strong style="display:block;color:var(--text-soft);font-size:1.1rem;margin-bottom:6px">${label}</strong>
        ${note}
      </div>`;
  };
}

// Teclado (tela larga): N captura, / busca. Não vale enquanto se digita nem
// com uma janela aberta. Esc já fecha janelas e a busca.
let shellUid = null;
function capture(uid) {
  openCapture(uid);
  // Com teclado físico, o cursor já começa no texto.
  if (matchMedia(WIDE).matches) document.getElementById("cap-text")?.focus();
}
window.addEventListener("keydown", (e) => {
  if (!shellUid || e.ctrlKey || e.metaKey || e.altKey || e.repeat || !matchMedia(WIDE).matches) return;
  if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
  if (document.querySelector(".modal-overlay, .search-overlay")) return;
  if (e.key === "n" || e.key === "N") { e.preventDefault(); capture(shellUid); }
  else if (e.key === "/") { e.preventDefault(); openSearch(shellUid); }
});

function registerRoutes() {
  registerRoute("/hoje", {
    title: "Hoje",
    render: renderDashboard,
  });
  registerRoute("/rotinas", {
    title: "Rotinas",
    render: renderRoutines,
  });
  registerRoute("/tarefas", {
    title: "Tarefas",
    render: renderTasks,
  });
  registerRoute("/mais", {
    title: "Mais",
    render: renderMore,
  });
  registerRoute("/projetos", {
    title: "Projetos",
    render: renderProjects,
  });
  registerRoute("/conhecimento", {
    title: "Conhecimento",
    render: renderNotes,
  });
  registerRoute("/datas", {
    title: "Datas",
    render: renderEvents,
  });
  registerRoute("/leitura", {
    title: "Leitura",
    render: renderReading,
  });
  registerRoute("/apps", {
    title: "Outros apps",
    render: renderApps,
  });
  registerRoute("/frases", {
    title: "Frases",
    render: renderQuotes,
  });
  registerRoute("/tags", {
    title: "Tags",
    render: renderTags,
  });
}

/* ---------- Boot ---------- */
let shellMounted = false;

// Finaliza um eventual login por redirect (fallback do popup no PWA) antes de
// observar o estado de autenticação.
completeRedirectSignIn();

onAuth(async (user) => {
  if (!user) {
    shellMounted = false;
    shellUid = null;
    renderAuthGate();
    return;
  }

  try {
    await ensureUserDoc(user);
  } catch (err) {
    console.error("Falha ao garantir users/{uid}:", err);
  }

  if (!shellMounted) {
    const ctx = { uid: user.uid, user };
    setContext(ctx);
    renderShell(ctx);
    shellUid = user.uid;
    registerRoutes();
    startRouter();
    shellMounted = true;
  }
});
