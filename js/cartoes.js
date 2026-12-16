// cartoes.js — em qual fatura cai uma compra no crédito. Funções puras.
//
// Regra usada (a mais comum nos bancos): compra ANTES do dia de fechamento cai na
// fatura que fecha este mês; compra NO dia do fechamento ou depois cai na seguinte.
// Por isso o dia do fechamento é o "melhor dia de compra".
//
// Uma fatura é identificada pela data de VENCIMENTO ("2027-01-10").

import { criarData, chave, somarDias, ultimoDiaDoMes, proximoDiaDoMes } from "./datas.js";

/** Dia X de um mês, sem passar do último dia (31 em fevereiro → 28/29). */
function diaNoMes(ano, mes, dia) {
  return criarData(ano, mes, Math.min(dia, ultimoDiaDoMes(ano, mes)));
}

/** Data em que fecha a fatura de uma compra feita em `data`. */
export function fechamentoDaCompra(cartao, data) {
  const ano = data.getFullYear();
  const mes = data.getMonth() + 1;
  const fechaEsteMes = diaNoMes(ano, mes, cartao.fechamento);
  if (data < fechaEsteMes) return fechaEsteMes;
  const seguinte = new Date(ano, mes, 1); // 1º dia do mês seguinte
  return diaNoMes(seguinte.getFullYear(), seguinte.getMonth() + 1, cartao.fechamento);
}

/** Vencimento da fatura de uma compra: o 1º dia de vencimento DEPOIS do fechamento. */
export function vencimentoDaCompra(cartao, data) {
  return proximoDiaDoMes(cartao.vencimento, somarDias(fechamentoDaCompra(cartao, data), 1));
}

/** Chave da fatura "de agora": onde cairia uma compra feita hoje. Faturas com
 *  vencimento até ela já pesam no "pode gastar"; as depois dela são parcelas futuras. */
export function faturaAtual(cartao, hoje) {
  return chave(vencimentoDaCompra(cartao, hoje));
}

/** Divide um valor em n parcelas de centavos inteiros. A sobra vai na 1ª parcela:
 *  R$ 100 em 3x = 33,34 + 33,33 + 33,33. */
export function dividirParcelas(valor, n) {
  const base = Math.floor(valor / n);
  const sobra = valor - base * n;
  return Array.from({ length: n }, (_, i) => base + (i === 0 ? sobra : 0));
}

/** Lista [{ fatura: "2027-01-10", valor }] — uma entrada por parcela. */
export function parcelasDaCompra(cartao, data, valor, n = 1) {
  const primeiro = vencimentoDaCompra(cartao, data);
  return dividirParcelas(valor, n).map((v, i) => {
    const mes = new Date(primeiro.getFullYear(), primeiro.getMonth() + i, 1);
    return { fatura: chave(diaNoMes(mes.getFullYear(), mes.getMonth() + 1, cartao.vencimento)), valor: v };
  });
}
