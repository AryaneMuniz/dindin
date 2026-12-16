// movimento.js — o que faz o app "reagir": números que andam até o valor novo, barras
// que enchem, e o "ir para" que abre outra tela já no lugar certo (destacado).
//
// Como os números sabem de onde vieram: cada um tem uma chave (data-anima="pode").
// Guardamos o último valor de cada chave. Quando a tela é desenhada de novo e o valor
// mudou, ele conta do antigo até o novo. Primeira vez (abriu o app): só mostra.

import { reais } from "./dinheiro.js";

const vistos = new Map();
const semMovimento = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** <span data-anima="chave" data-centavos="123">R$ 1,23</span> */
export const numero = (chave, centavos, prefixo = "") =>
  `<span data-anima="${chave}" data-centavos="${centavos}" data-prefixo="${prefixo}">${prefixo}${reais(centavos)}</span>`;

/** <span data-barra="chave" style="width:40%"></span> (dentro de .progresso) */
export const barra = (chave, pct) =>
  `<span data-barra="${chave}" style="width:${Math.max(0, Math.min(100, pct))}%"></span>`;

function contar(el, de, para) {
  const prefixo = el.dataset.prefixo ?? "";
  const inicio = performance.now(), duracao = 650;
  const passo = (t) => {
    const p = Math.min(1, (t - inicio) / duracao);
    const suave = 1 - (1 - p) ** 3; // começa rápido, chega devagar
    el.textContent = prefixo + reais(Math.round(de + (para - de) * suave));
    if (p < 1 && el.isConnected) requestAnimationFrame(passo);
  };
  el.textContent = prefixo + reais(de);
  el.classList.add(para < de ? "desceu" : "subiu");
  requestAnimationFrame(passo);
}

/** Procura números e barras novos na tela e anima os que mudaram. */
export function animar(raiz = document) {
  for (const el of raiz.querySelectorAll("[data-anima]:not([data-visto])")) {
    el.dataset.visto = "";
    const k = el.dataset.anima, para = Number(el.dataset.centavos), de = vistos.get(k);
    vistos.set(k, para);
    if (de != null && de !== para && !semMovimento()) contar(el, de, para);
  }
  for (const el of raiz.querySelectorAll("[data-barra]:not([data-visto])")) {
    el.dataset.visto = "";
    const k = "barra:" + el.dataset.barra, para = parseFloat(el.style.width), de = vistos.get(k);
    vistos.set(k, para);
    if (de == null || de === para || semMovimento()) continue;
    el.style.transition = "none";
    el.style.width = `${de}%`;
    void el.offsetWidth; // o navegador "desenha" o antigo antes de ir para o novo
    el.style.transition = "";
    el.style.width = `${para}%`;
  }
}

/** Fica olhando a tela: cada vez que algo é desenhado, anima o que mudou. */
export function ligarMovimento() {
  let pedido = false;
  new MutationObserver(() => {
    if (pedido) return;
    pedido = true;
    requestAnimationFrame(() => { pedido = false; animar(); });
  }).observe(document.body, { childList: true, subtree: true });
}

// ---------- "ir para" com destaque ----------
// Quem leva: focar({ tipo: "fatura", k: "c1:2027-01-05" }) e muda de tela.
// Quem recebe: pegarFoco("fatura") na hora de desenhar (uma vez só).

let foco = null;
export const focar = (f) => { foco = f; };
export function pegarFoco(tipo) {
  if (foco?.tipo !== tipo) return null;
  const f = foco;
  foco = null;
  return f;
}

/** Rola até o elemento e pisca o fundo, para o olho achar onde chegou. */
export function destacar(el) {
  if (!el) return;
  requestAnimationFrame(() => {
    el.scrollIntoView({ block: "center", behavior: semMovimento() ? "auto" : "smooth" });
    el.classList.add("destaque");
    setTimeout(() => el.classList.remove("destaque"), 1600);
  });
}
