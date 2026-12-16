// app.js — o "porteiro" do app: decide qual tela mostrar.
//   sem configuração salva → configuração inicial (primeiro acesso)
//   com configuração        → tela principal (sem #), Configurações (#config),
//                             lançar gasto (#lancar), lançar entrada (#entrada), gastos do mês (#gastos),
//                             faturas (#faturas) ou futuro (#futuro). Embaixo, a barra de abas.

import { carregar, salvarEstado } from "./armazenamento.js";
import { lancarAssinaturas } from "./assinaturas.js";
import { mostrarAssistente, mostrarConfiguracoes } from "./configuracao.js";
import { mostrarInicio, avisar } from "./inicio.js";
import { mostrarLancar } from "./lancar.js";
import { mostrarGastos, irParaMesAtual } from "./gastos.js";
import { mostrarFaturas } from "./faturas.js";
import { mostrarContas } from "./contas.js";
import { mostrarFuturo } from "./futuro.js";
import { hoje, chave } from "./datas.js";
import { preencherIcones } from "./icones.js";
import { ligarMovimento } from "./movimento.js";
import { travaLigada, mostrarTrava } from "./trava.js";
import { aplicarTema, ouvirAparelho } from "./tema.js";

aplicarTema();
ouvirAparelho();

let raiz = document.getElementById("app");
// Ordem das telas: ir para uma "à direita" desliza da direita, e vice-versa.
const ORDEM = ["inicio", "contas", "faturas", "lancar", "entrada", "gastos", "futuro", "config"];
let telaAntes = null;
preencherIcones(document.getElementById("abas"));

function irPara(tela) {
  // "Pagar" abre a última das duas (Contas ou Faturas) que a pessoa usou.
  if (tela === "pagar") tela = localStorage.getItem("dindin.abaPagar") === "faturas" ? "faturas" : "contas";
  const alvo = ["config", "lancar", "entrada", "gastos", "faturas", "futuro", "contas"].includes(tela) ? `#${tela}` : "";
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

  const { config, estado } = carregar();
  // Chegou o dia de alguma assinatura? Vira gasto no cartão (uma vez só).
  if (config?.assinaturas?.length) {
    const novo = lancarAssinaturas({ config, estado, hoje: hoje() });
    if (novo !== estado) salvarEstado(novo);
  }
  window.scrollTo(0, 0);
  // Guarda qual tela e qual dia estão desenhados (ver o "visibilitychange" lá embaixo).
  document.body.dataset.dia = chave(hoje());
  document.body.toggleAttribute("data-ocultar", localStorage.getItem("dindin.ocultar") === "1");
  // "#config/cartoes" é a aba Ajustes (config) aberta num assunto.
  const tela = !config ? "assistente" : location.hash.slice(1).split("/")[0] || "inicio";
  document.body.dataset.tela = tela;
  if (telaAntes && telaAntes !== tela) {
    novo.style.setProperty("--de", `${Math.sign(ORDEM.indexOf(tela) - ORDEM.indexOf(telaAntes)) * 24}px`);
    novo.classList.add("troca");
  }
  telaAntes = tela;
  // Abas: aparecem nas telas principais e marcam a aba aberta.
  const abas = document.getElementById("abas");
  abas.hidden = ["assistente", "lancar", "entrada"].includes(tela);
  const abaDaTela = ["contas", "faturas"].includes(tela) ? "pagar" : tela;
  for (const b of abas.querySelectorAll("[data-aba]")) {
    if (b.dataset.aba === abaDaTela) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  if (!config) return mostrarAssistente(novo, () => irPara("inicio"));
  if (tela === "config") return mostrarConfiguracoes(novo, () => irPara("inicio"));
  if (location.hash === "#lancar") return mostrarLancar(novo, irPara, avisar);
  if (location.hash === "#entrada") return mostrarLancar(novo, irPara, avisar, { tipoInicial: "entrada" });
  if (location.hash === "#gastos") return mostrarGastos(novo, irPara);
  if (location.hash === "#faturas") return mostrarFaturas(novo);
  if (location.hash === "#contas") return mostrarContas(novo);
  if (location.hash === "#futuro") return mostrarFuturo(novo);
  mostrarInicio(novo, irPara);
}

document.getElementById("abas").addEventListener("click", (e) => {
  const aba = e.target.closest("[data-aba]")?.dataset.aba;
  if (aba) irPara(aba);
});

// Botão "voltar" do celular troca o #config: redesenha.
window.addEventListener("hashchange", desenhar);

// Voltou para o app e virou o dia? Refaz a conta — mas SÓ nas telas que só mostram
// números. Em tela de formulário (lançar, configurações) redesenhar apagaria o que a
// pessoa estava digitando.
const TELAS_SO_LEITURA = ["inicio", "gastos", "faturas", "futuro", "contas"];
let saiuEm = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { saiuEm = Date.now(); return; }
  // Bloqueio ligado e ficou fora mais de 1 minuto: pede o Face ID de novo.
  if (travaLigada() && Date.now() - saiuEm > 60000) return travar();
  if (!TELAS_SO_LEITURA.includes(document.body.dataset.tela)) return;
  if (document.body.dataset.dia !== chave(hoje())) desenhar();
});

/** Mostra a tela de bloqueio; destravou → desenha a tela de antes. */
function travar() {
  document.getElementById("abas").hidden = true;
  const novo = raiz.cloneNode(false);
  raiz.replaceWith(novo);
  raiz = novo;
  document.body.dataset.tela = "trava";
  mostrarTrava(novo, desenhar);
}

ligarMovimento(); // números e barras animam sozinhos quando mudam
if (travaLigada()) travar();
else desenhar();

// Registra o service worker (sw.js): é o que deixa abrir sem internet.
// Só funciona em https ou localhost — o GitHub Pages é https.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
