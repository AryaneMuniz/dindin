// calculo.js — a conta do "você pode gastar hoje". Função pura, sem tela.
//
// Todo dinheiro está em CENTAVOS (número inteiro): R$ 41,56 = 4156.
// Por quê? Computador erra conta com vírgula: 0.1 + 0.2 dá 0.30000000000000004.
// Com centavos inteiros a conta é sempre exata; só viramos "R$" na hora de mostrar.

import { diasEntre } from "./datas.js";

/**
 * @param {object} p
 * @param {Date}   p.hoje
 * @param {Date}   p.dataProximoPagamento
 * @param {number} p.saldo         saldo AGORA, já sem os gastos de hoje (centavos)
 * @param {number} p.gastoHoje     quanto já foi gasto hoje (centavos)
 * @param {number} p.compromissos  o que ainda vai sair antes do próximo pagamento:
 *                                 contas, fatura separada, guardar, investir (centavos)
 */
export function calcularDia({ hoje, dataProximoPagamento, saldo, gastoHoje, compromissos }) {
  // Dias que o dinheiro precisa durar: de hoje até a VÉSPERA do pagamento.
  // (No dia do pagamento quem paga as contas já é o dinheiro novo.)
  const dias = Math.max(1, diasEntre(hoje, dataProximoPagamento));

  // Devolvemos o gasto de hoje ao saldo para achar o "livre no começo do dia".
  // Assim o valor por dia não muda a cada cafezinho — só o "resta hoje" muda.
  const livre = saldo + gastoHoje - compromissos;

  // Arredonda para BAIXO: melhor sobrar 1 centavo do que faltar.
  const porDia = Math.floor(livre / dias);

  const restaHoje = porDia - gastoHoje;

  return {
    dias,
    livre,
    porDia,
    restaHoje,
    estourou: restaHoje < 0,
    noVermelho: livre < 0,
  };
}
