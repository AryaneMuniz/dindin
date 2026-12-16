// tema.js — modo claro, escuro ou automático (segue o iPhone).
// A escolha fica só neste aparelho (localStorage). O CSS lê o atributo
// <html data-tema="..."> e troca as variáveis de cor; o resto do app não muda nada.

const CHAVE = "dindin.tema";
export const TEMAS = { auto: "Automático", claro: "Claro", escuro: "Escuro" };
const FUNDO = { claro: "#f4f2ee", escuro: "#14161c" }; // = --fundo de cada tema no CSS

export function temaEscolhido() {
  const t = typeof localStorage !== "undefined" ? localStorage.getItem(CHAVE) : null;
  return t in TEMAS ? t : "auto";
}

/** "auto" vira "claro" ou "escuro" conforme o aparelho. */
export function temaResolvido(escolha, aparelhoEscuro) {
  return escolha === "auto" ? (aparelhoEscuro ? "escuro" : "claro") : escolha;
}

const prefereEscuro = () => matchMedia("(prefers-color-scheme: dark)").matches;

/** Põe o tema na página e acerta a cor da barra do navegador. */
export function aplicarTema(escolha = temaEscolhido()) {
  document.documentElement.dataset.tema = escolha;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = FUNDO[temaResolvido(escolha, prefereEscuro())];
}

export function escolherTema(escolha) {
  localStorage.setItem(CHAVE, escolha);
  aplicarTema(escolha);
}

/** No automático, o iPhone trocando de claro para escuro (à noite) troca o app junto. */
export function ouvirAparelho() {
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => aplicarTema());
}
