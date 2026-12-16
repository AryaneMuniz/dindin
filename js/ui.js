// ui.js — pequenas ferramentas usadas pelas telas.

export const $ = (seletor, raiz = document) => raiz.querySelector(seletor);
export const $$ = (seletor, raiz = document) => [...raiz.querySelectorAll(seletor)];

/** Escapa texto antes de colocar no HTML. Sem isso, um nome como "<b>Ary" viraria
 *  código de verdade na página. Regra: tudo que a pessoa digitou passa por aqui. */
export function esc(texto) {
  return String(texto ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Identificador único para pagamentos, cartões e contas. É ele (e não o nome) que
 *  liga as coisas: renomear "Salário" para "Salário WPP" não quebra nada. */
export function novoId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID().slice(0, 8);
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** <option>s de um <select> a partir de um objeto { valor: "texto" }. */
export function opcoes(mapa, selecionado) {
  return Object.entries(mapa)
    .map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(selecionado) ? " selected" : ""}>${esc(t)}</option>`)
    .join("");
}

/** Topo da aba "Pagar": Contas | Faturas. Lembra a última escolhida. */
export function seletorPagar(ativa) {
  localStorage.setItem("dindin.abaPagar", ativa);
  const item = (id, nome) => `<a href="#${id}"${id === ativa ? ' aria-current="page"' : ""}>${nome}</a>`;
  return `<header class="topo"><h1 class="titulo-tela">Pagar</h1></header><nav class="seletor" aria-label="Pagar">${item("contas", "Contas")}${item("faturas", "Faturas")}</nav>`;
}

export const diaExtenso = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
export const diaCurto = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
