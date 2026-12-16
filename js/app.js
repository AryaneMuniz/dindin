// app.js — o "porteiro" do app: decide qual tela mostrar.
//   sem configuração salva → configuração inicial (primeiro acesso)
//   com configuração        → tela principal (sem #), Configurações (#config),
//                             lançar gasto (#lancar) ou gastos do mês (#gastos)

import { carregar } from "./armazenamento.js";
import { mostrarAssistente, mostrarConfiguracoes } from "./configuracao.js";
import { mostrarInicio, avisar } from "./inicio.js";
import { mostrarLancar } from "./lancar.js";
import { mostrarGastos, irParaMesAtual } from "./gastos.js";
import { hoje, chave } from "./datas.js";

let raiz = document.getElementById("app");

function irPara(tela) {
  const alvo = ["config", "lancar", "gastos"].includes(tela) ? `#${tela}` : "";
  if (tela === "gastos") irParaMesAtual();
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
  if (location.hash === "#lancar") return mostrarLancar(novo, irPara, avisar);
  if (location.hash === "#gastos") return mostrarGastos(novo, irPara);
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
