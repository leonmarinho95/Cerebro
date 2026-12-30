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
function renderShell(ctx) {
  appEl.innerHTML = `
    <header class="topbar">
      <h1 id="topbar-title">Hoje</h1>
      <div style="display:flex;align-items:center;gap:8px">
        <span class="topbar-date">${formatHeaderDate()}</span>
        <button class="icon-btn" id="btn-search" aria-label="Buscar">${icons.search}</button>
      </div>
    </header>

    <main id="view" class="view"></main>

    <nav class="bottombar" aria-label="Navegação principal">
      <button class="tab" data-route="/hoje">${icons.hoje}<span>Hoje</span></button>
      <button class="tab" data-route="/rotinas">${icons.rotinas}<span>Rotinas</span></button>
      <button class="tab capture" aria-label="Capturar">
        <span class="capture-btn" id="btn-capture">${icons.plus}</span>
      </button>
      <button class="tab" data-route="/tarefas">${icons.tarefas}<span>Tarefas</span></button>
      <button class="tab" data-route="/mais">${icons.mais}<span>Mais</span></button>
    </nav>
  `;

  // Navegação das abas
  appEl.querySelectorAll(".tab[data-route]").forEach((tab) => {
    tab.addEventListener("click", () => navigate(tab.dataset.route));
  });

  // Captura rápida — cria uma tarefa por padrão
  document.getElementById("btn-capture").addEventListener("click", () => {
    openCapture(ctx.uid);
  });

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
    registerRoutes();
    startRouter();
    shellMounted = true;
  }
});
