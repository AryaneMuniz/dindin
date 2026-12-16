// app.js — o "porteiro" do app: decide qual tela mostrar.
//   sem configuração salva → configuração inicial (primeiro acesso)
//   com configuração        → tela principal (sem #), Configurações (#config),
//                             lançar gasto (#lancar), lançar entrada (#entrada) ou gastos do mês (#gastos)

import { carregar } from "./armazenamento.js";
import { mostrarAssistente, mostrarConfiguracoes } from "./configuracao.js";
import { mostrarInicio, avisar } from "./inicio.js";
import { mostrarLancar } from "./lancar.js";
import { mostrarGastos, irParaMesAtual } from "./gastos.js";
import { hoje, chave } from "./datas.js";

let raiz = document.getElementById("app");

function irPara(tela) {
  const alvo = ["config", "lancar", "entrada", "gastos"].includes(tela) ? `#${tela}` : "";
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
  // Guarda qual tela e qual dia estão desenhados (ver o "visibilitychange" lá embaixo).
  document.body.dataset.dia = chave(hoje());
  document.body.dataset.tela = !config ? "assistente" : location.hash.slice(1) || "inicio";
  if (!config) return mostrarAssistente(novo, () => irPara("inicio"));
  if (location.hash === "#config") return mostrarConfiguracoes(novo, () => irPara("inicio"));
  if (location.hash === "#lancar") return mostrarLancar(novo, irPara, avisar);
  if (location.hash === "#entrada") return mostrarLancar(novo, irPara, avisar, { tipoInicial: "entrada" });
  if (location.hash === "#gastos") return mostrarGastos(novo, irPara);
  mostrarInicio(novo, irPara);
}

// Botão "voltar" do celular troca o #config: redesenha.
window.addEventListener("hashchange", desenhar);

// Voltou para o app e virou o dia? Refaz a conta — mas SÓ nas telas que só mostram
// números. Em tela de formulário (lançar, configurações) redesenhar apagaria o que a
// pessoa estava digitando.
const TELAS_SO_LEITURA = ["inicio", "gastos"];
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (!TELAS_SO_LEITURA.includes(document.body.dataset.tela)) return;
  if (document.body.dataset.dia !== chave(hoje())) desenhar();
});

desenhar();

// Registra o service worker (sw.js): é o que deixa abrir sem internet.
// Só funciona em https ou localhost — o GitHub Pages é https.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
