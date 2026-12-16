// app.js — o "porteiro" do app: decide qual tela mostrar.
//   sem configuração salva → configuração inicial (primeiro acesso)
//   com configuração        → tela principal, ou Configurações (endereço #config)

import { carregar } from "./armazenamento.js";
import { mostrarAssistente, mostrarConfiguracoes } from "./configuracao.js";
import { mostrarInicio } from "./inicio.js";
import { hoje, chave } from "./datas.js";

let raiz = document.getElementById("app");

function irPara(tela) {
  const alvo = tela === "config" ? "#config" : "";
  // Mudar o # dispara o "hashchange", que já redesenha. Se não mudou, redesenha aqui.
  if (location.hash !== alvo) location.hash = alvo;
  else desenhar();
}

function desenhar() {
  // Cada tela instala os próprios ouvintes; trocamos o elemento por um novo
  // (vazio) para os ouvintes da tela anterior irem embora junto com ele.
  const novo = raiz.cloneNode(false);
  raiz.replaceWith(novo);
  raiz = novo;

  const { config } = carregar();
  window.scrollTo(0, 0);
  if (!config) return mostrarAssistente(novo, () => irPara("inicio"));
  if (location.hash === "#config") return mostrarConfiguracoes(novo, () => irPara("inicio"));
  mostrarInicio(novo, irPara);
  window.scrollTo(0, 0);
  document.body.dataset.dia = chave(hoje());
}

// Botão "voltar" do celular troca o #config: redesenha.
window.addEventListener("hashchange", desenhar);

// Voltou para o app e virou o dia? Refaz a conta.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && document.body.dataset.dia !== chave(hoje())) desenhar();
});

desenhar();

// Registra o service worker (sw.js): é o que deixa abrir sem internet.
// Só funciona em https ou localhost — o GitHub Pages é https.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
