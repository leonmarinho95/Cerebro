// modules/projects-logic.js
// Lógica pura de projetos (sem Firestore, sem DOM).

import { todayKey, toDayKey, diffDays } from "../lib/dates.js";

// Projeto sem nenhuma atividade há este tanto de dias é sinalizado "parado".
export const STALE_DAYS = 14;

// Progresso derivado: % de tarefas concluídas sobre o total (não-arquivadas).
// Retorna { done, total, pct } — pct é inteiro 0..100; total 0 => pct 0.
export function projectProgress(tasks) {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "done").length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return { done, total, pct };
}

// Ordena projetos para a lista: ativos primeiro, depois concluídos; dentro de
// cada grupo, por nome.
export function compareProjects(a, b) {
  const rank = { active: 0, done: 1 };
  const ra = rank[a.status] ?? 2;
  const rb = rank[b.status] ?? 2;
  if (ra !== rb) return ra - rb;
  return (a.name || "").localeCompare(b.name || "", "pt-BR");
}

// Posição efetiva da tarefa no projeto: 'order' manual, com fallback para a
// data de criação (tarefas antigas sem order). Mesma regra do detalhe.
export function taskOrder(t) {
  return t.order ?? (t.createdAt?.seconds || 0) * 1000;
}

// Próxima ação do projeto: a primeira tarefa aberta na ordem definida.
// tasks: tarefas do projeto (qualquer status). Retorna a tarefa ou null.
export function nextAction(tasks) {
  const open = tasks.filter((t) => t.status === "open").sort((a, b) => taskOrder(a) - taskOrder(b));
  return open[0] || null;
}

// Data (dayKey) da última atividade real: tarefa criada ou concluída.
// Adiar uma data não conta como avanço. Sem tarefas, vale a criação do projeto.
export function lastActivityKey(project, tasks) {
  let max = project.createdAt?.seconds || 0;
  for (const t of tasks) {
    max = Math.max(max, t.createdAt?.seconds || 0, t.completedAt?.seconds || 0);
  }
  return max ? toDayKey(new Date(max * 1000)) : null;
}

// Dias sem atividade, se o projeto ativo estiver parado; senão null.
export function staleDays(project, tasks, today = todayKey()) {
  if (project.status !== "active") return null;
  const last = lastActivityKey(project, tasks);
  if (!last) return null;
  const d = diffDays(last, today);
  return d >= STALE_DAYS ? d : null;
}

// Na tela de Tarefas, tarefas de projetos ativos ficam ocultas, exceto:
//  - a próxima ação de cada projeto;
//  - as que têm data vencendo hoje ou já vencida (compromisso marcado).
// Retorna { visible, hidden, nextIds } — nextIds: Set das próximas ações.
export function splitProjectTasks(tasks, activeProjectIds, today = todayKey()) {
  const byProj = {};
  for (const t of tasks) {
    if (t.status === "open" && t.projectId && activeProjectIds.has(t.projectId)) {
      (byProj[t.projectId] ||= []).push(t);
    }
  }
  const nextIds = new Set();
  for (const list of Object.values(byProj)) {
    const n = nextAction(list);
    if (n) nextIds.add(n.id);
  }
  const visible = [];
  const hidden = [];
  for (const t of tasks) {
    const managed = t.status === "open" && t.projectId && activeProjectIds.has(t.projectId);
    const dueNow = t.dueDate && diffDays(today, t.dueDate) <= 0;
    if (!managed || nextIds.has(t.id) || dueNow) visible.push(t);
    else hidden.push(t);
  }
  return { visible, hidden, nextIds };
}
