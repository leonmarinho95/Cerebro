// modules/apps.js
// Tela "Outros apps": atalhos e conexões. Tudo começa desligado; cada pessoa
// liga só o que usa.

import { APPS } from "./apps-config.js";
import { linkedApps, connectApp, disconnectApp, setShowValues } from "./apps-data.js";
import { auth } from "../firebase.js";
import { toast } from "../lib/ui.js";
import { escapeHtml } from "../lib/util.js";

export function renderApps(container, ctx) {
  const { uid } = ctx;
  let busy = null;

  function paint() {
    const links = linkedApps(uid);
    container.innerHTML = `
      <p class="list-sub" style="margin:4px 2px 14px">Conecte para ver um resumo na tela Hoje. Vale só para a sua conta e neste aparelho, e nada é alterado no outro app.</p>
      <div class="app-list">${Object.entries(APPS).map(([id, a]) => {
        const link = links[id];
        return `
        <section class="app-card">
          <div class="app-top">
            <div><h2>${a.name}</h2><p>${link ? `Conectado${link.email ? ` · ${escapeHtml(link.email)}` : ""}` : a.about}</p></div>
            <a class="btn-ghost" href="${a.href}" target="_blank" rel="noopener" aria-label="Abrir ${a.name}">Abrir</a>
          </div>
          ${a.config ? `<div class="app-actions">
            ${link ? `
              ${a.values ? `<label class="app-switch"><input type="checkbox" data-values="${id}" ${link.values ? "checked" : ""} /> Mostrar valores em reais</label>` : "<span></span>"}
              <button class="link-btn" data-off="${id}">Desconectar</button>`
            : `<button class="btn-primary" data-on="${id}" ${busy ? "disabled" : ""}>${busy === id ? "Conectando…" : "Conectar"}</button>`}
          </div>` : ""}
        </section>`;
      }).join("")}</div>`;
  }

  const onClick = async (e) => {
    const on = e.target.closest("[data-on]")?.dataset.on;
    const off = e.target.closest("[data-off]")?.dataset.off;
    if (on) {
      const opening = connectApp(uid, on, auth.currentUser?.email); // antes de repintar: ainda é o toque
      busy = on; paint();
      try { await opening; toast("Pronto. O resumo está em Hoje"); }
      catch (err) { console.error(err.cause || err); toast(err.message); }
      busy = null;
      if (container.querySelector(".app-card")) paint();
    } else if (off) {
      disconnectApp(uid, off).catch(console.error);
      paint();
      toast("Conexão desfeita");
    }
  };
  const onChange = (e) => {
    const id = e.target.dataset.values;
    if (id) setShowValues(uid, id, e.target.checked);
  };
  container.addEventListener("click", onClick);
  container.addEventListener("change", onChange);
  paint();
  return () => {
    container.removeEventListener("click", onClick);
    container.removeEventListener("change", onChange);
  };
}
