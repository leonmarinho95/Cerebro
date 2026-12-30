// modules/more.js
// Tela "Mais" — agrupa destinos de ritmo semanal que não ocupam a barra
// inferior: Projetos (fatia e) e Conhecimento (fatia f, ainda placeholder).

import { navigate } from "../router.js";
import { icons } from "../lib/icons.js";
import { getThemeChoice, setThemeChoice } from "../lib/theme.js";

const THEMES = [["light", "Claro"], ["dark", "Escuro"], ["auto", "Automático"]];

export function renderMore(container, ctx) {
  container.innerHTML = `
    <div class="more-menu">
      <button class="more-item" data-go="/projetos">
        <span class="more-icon">${icons.folder}</span>
        <span class="more-text">
          <span class="more-title">Projetos</span>
          <span class="more-sub">Frentes com várias tarefas</span>
        </span>
        <span class="more-arrow">${icons.chevron}</span>
      </button>

      <button class="more-item" data-go="/datas">
        <span class="more-icon">${icons.hoje}</span>
        <span class="more-text">
          <span class="more-title">Datas</span>
          <span class="more-sub">Compromissos e aniversários</span>
        </span>
        <span class="more-arrow">${icons.chevron}</span>
      </button>

      <button class="more-item" data-go="/conhecimento">
        <span class="more-icon">${icons.book}</span>
        <span class="more-text">
          <span class="more-title">Conhecimento</span>
          <span class="more-sub">Notas e informações</span>
        </span>
        <span class="more-arrow">${icons.chevron}</span>
      </button>

      <button class="more-item" data-go="/leitura">
        <span class="more-icon">${icons.bookmark}</span>
        <span class="more-text">
          <span class="more-title">Leitura</span>
          <span class="more-sub">Livro atual, trechos e estante</span>
        </span>
        <span class="more-arrow">${icons.chevron}</span>
      </button>

      <button class="more-item" data-go="/frases">
        <span class="more-icon">${icons.quote}</span>
        <span class="more-text">
          <span class="more-title">Frases</span>
          <span class="more-sub">As do dia, só na sua conta</span>
        </span>
        <span class="more-arrow">${icons.chevron}</span>
      </button>

      <button class="more-item" data-go="/apps">
        <span class="more-icon">${icons.grid}</span>
        <span class="more-text">
          <span class="more-title">Outros apps</span>
          <span class="more-sub">Abrir e conectar Capital, Garagem e outros</span>
        </span>
        <span class="more-arrow">${icons.chevron}</span>
      </button>

      <button class="more-item" data-go="/tags">
        <span class="more-icon">${icons.tag}</span>
        <span class="more-text">
          <span class="more-title">Tags</span>
          <span class="more-sub">Tudo reunido por etiqueta</span>
        </span>
        <span class="more-arrow">${icons.chevron}</span>
      </button>
    </div>

    <div class="section-title" id="theme-label">Aparência</div>
    <div class="theme-switch" role="group" aria-labelledby="theme-label">
      ${THEMES.map(([value, label]) => `<button class="theme-opt" data-theme-choice="${value}">${label}</button>`).join("")}
    </div>
  `;

  const themeBtns = container.querySelectorAll("[data-theme-choice]");
  const markTheme = () => themeBtns.forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.themeChoice === getThemeChoice()));
  });
  themeBtns.forEach((btn) => btn.addEventListener("click", () => {
    setThemeChoice(btn.dataset.themeChoice);
    markTheme();
  }));
  markTheme();

  container.querySelectorAll(".more-item[data-go]").forEach((btn) => {
    const go = btn.dataset.go;
    if (!go) return;
    btn.addEventListener("click", () => navigate(go));
  });
}
