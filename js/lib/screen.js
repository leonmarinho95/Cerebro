// lib/screen.js
// Tamanhos de tela. Precisam ser iguais aos @media de css/desktop.css.
//   WIDE     menu lateral no lugar da barra de baixo (tablet deitado, computador)
//   DESKTOP  além do menu, telas em duas colunas
export const WIDE = "(min-width: 800px) and (min-height: 480px)";
export const DESKTOP = "(min-width: 1100px) and (min-height: 480px)";
export const isWide = () => matchMedia(WIDE).matches;
export const isDesktop = () => matchMedia(DESKTOP).matches;

// Chama fn quando a tela cruza o limite. Devolve a função que cancela.
export function onScreenChange(media, fn) {
  const m = matchMedia(media);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
}
