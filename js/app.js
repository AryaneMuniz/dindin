// app.js — a tela. Junta as regras (datas.js) com a conta (calculo.js) e escreve no HTML.
//
// ETAPA 1: os valores abaixo são INVENTADOS, só para ver a tela funcionando.
// Na Etapa 2 eles saem daqui e passam a vir da configuração inicial (salva no celular).

import { hoje, proximoPagamento, pagamentoAtual, chave } from "./datas.js";
import { calcularDia } from "./calculo.js";

const CONFIG_DE_TESTE = {
  nome: "Ary",
  pagamentos: [
    { id: "adiantamento", nome: "Adiantamento", valor: 120000, tipo: "dia_fixo", dia: 15,
      seNaoForDiaUtil: "antecipa", inicio: "2026-01-01", fim: null, ajustes: {} },
    { id: "salario", nome: "Salário", valor: 180000, tipo: "ultimo_dia",
      seNaoForDiaUtil: "antecipa", inicio: "2026-01-01", fim: null, ajustes: {} },
  ],
};

const SITUACAO_DE_TESTE = {
  saldo: 120000,       // R$ 1.200,00
  gastoHoje: 2000,     // R$ 20,00
  compromissos: 53504, // R$ 535,04
};

// ---------- Formatação (Intl = o formatador de números e datas do próprio navegador) ----------
const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const reais = (centavos) => moeda.format(centavos / 100);
const diaExtenso = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
const diaCurto = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

// ---------- Monta a tela ----------
function mostrar() {
  const dataHoje = hoje();
  const proximo = proximoPagamento(CONFIG_DE_TESTE.pagamentos, dataHoje);
  const atual = pagamentoAtual(CONFIG_DE_TESTE.pagamentos, dataHoje);

  const r = calcularDia({
    hoje: dataHoje,
    dataProximoPagamento: proximo.data,
    ...SITUACAO_DE_TESTE,
  });

  const $ = (id) => document.getElementById(id);

  $("saudacao").textContent = `Oi, ${CONFIG_DE_TESTE.nome}!`;
  $("hoje").textContent = diaExtenso.format(dataHoje);

  if (r.noVermelho) {
    $("rotulo").textContent = "Até o próximo pagamento, você está no vermelho em";
    $("valor").textContent = reais(-r.livre);
    $("cartao").dataset.estado = "vermelho";
  } else if (r.estourou) {
    $("rotulo").textContent = "Hoje você passou do combinado em";
    $("valor").textContent = reais(-r.restaHoje);
    $("cartao").dataset.estado = "estourou";
  } else {
    $("rotulo").textContent = "Você pode gastar hoje";
    $("valor").textContent = reais(r.restaHoje);
    $("cartao").dataset.estado = "ok";
  }

  const plural = r.dias === 1 ? "dia" : "dias";
  $("proximo").textContent =
    `${proximo.regra.nome} cai em ${diaCurto.format(proximo.data)} · faltam ${r.dias} ${plural}`;

  $("livre").textContent = reais(r.livre);
  $("pordia").textContent = reais(r.porDia);
  $("gastohoje").textContent = reais(SITUACAO_DE_TESTE.gastoHoje);
  $("periodo").textContent = atual
    ? `Período do ${atual.regra.nome} (desde ${diaCurto.format(atual.data)})`
    : "Sem pagamento anterior";

  // Guardamos a data mostrada: se o app ficar aberto e virar a meia-noite, recalcula.
  document.body.dataset.dia = chave(dataHoje);
}

mostrar();

// Voltou para o app (trocou de aba / desbloqueou o celular)? Se o dia mudou, refaz a conta.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && document.body.dataset.dia !== chave(hoje())) mostrar();
});
