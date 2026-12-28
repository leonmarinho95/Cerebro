// lib/theme.js
// Tema claro/escuro. Regra: vale a última escolha feita neste aparelho; sem
// escolha salva, segue o sistema (e acompanha se ele mudar com o app aberto).
//
// O <head> do index.html repete a mesma decisão em um script curto, para a
// tela já abrir na cor certa. Se mudar a chave ou as cores aqui, mude lá.

const KEY = "cerebro-tema";
const BAR_COLOR = { dark: "#0f141b", light: "#f4f6f9" };
const systemLight = window.matchMedia("(prefers-color-scheme: light)");

// Usada se o armazenamento do navegador estiver bloqueado.
let memoryChoice = "auto";

// "light", "dark" ou "auto" (nenhuma escolha salva).
export function getThemeChoice() {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "dark" ? saved : "auto";
  } catch {
    return memoryChoice;
  }
}

export function setThemeChoice(choice) {
  memoryChoice = choice;
  try {
    if (choice === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch { /* sem armazenamento: vale só até fechar o app */ }
  applyTheme();
}

export function applyTheme() {
  const choice = getThemeChoice();
  const theme = choice === "auto" ? (systemLight.matches ? "light" : "dark") : choice;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR_COLOR[theme]);
}

export function initTheme() {
  applyTheme();
  systemLight.addEventListener("change", applyTheme);
}
