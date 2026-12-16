// acoes.js — o que acontece com o dinheiro quando a pessoa toca em algo.
// Funções puras: recebem config/estado e devolvem CÓPIAS novas (structuredClone),
// sem mexer no original. Assim dá para testar e não tem efeito escondido.
//
// A regra de ouro: marcar algo como pago tira o valor do SALDO e tira o compromisso
// da lista ao mesmo tempo. Então o "dinheiro livre" não muda — a conta já estava
// reservada. (É o mesmo truque da fatura que conversamos.)

import { chave } from "./datas.js";

export function chaveRecebimento(pagamento) {
  return `${pagamento.regra.id}:${chave(pagamento.original ?? pagamento.data)}`;
}

/**
 * @param descontar  true  = "paguei agora": tira do saldo.
 *                   false = "já estava descontado": o saldo que a pessoa digitou já é
 *                   depois de pagar (ex.: configurou o app depois de pagar as contas).
 *                   Aí só tira da lista, sem mexer no saldo.
 */
export function marcarPago({ config, estado, item, hoje, descontar = true }) {
  const cfg = structuredClone(config);
  const est = structuredClone(estado);
  // Fatura: paga-se o TOTAL (inclusive a parte de antes do app que ainda não contava).
  const valorPago = item.total ?? item.valor;
  if (descontar) est.saldo = { valor: est.saldo.valor - valorPago, em: chave(hoje) };
  est.pagos[item.id] = { valor: valorPago, em: chave(hoje), descontou: descontar };
  if (item.tipo === "fatura") {
    est.faturas[item.cartaoId] ??= {};
    est.faturasAnteriores ??= {};
    est.faturasAnteriores[item.cartaoId] ??= {};
    est.pagos[item.id].anterior = est.faturasAnteriores[item.cartaoId][item.venc] ?? 0;
    est.faturas[item.cartaoId][item.venc] = 0; // fatura paga zera
    est.faturasAnteriores[item.cartaoId][item.venc] = 0;
  }
  if (item.tipo === "reserva") est.reserva = (est.reserva ?? 0) + item.valor;
  if (item.tipo === "investir") est.investido = (est.investido ?? 0) + item.valor;
  return { config: cfg, estado: est };
}

/** Desfaz o "paguei" (tocou sem querer). Usa o valor que foi gravado na hora. */
export function desmarcarPago({ config, estado, item, hoje }) {
  const registro = estado.pagos[item.id];
  if (!registro) return { config, estado };
  const cfg = structuredClone(config);
  const est = structuredClone(estado);
  // Só devolve ao saldo se, na hora do "paguei", tinha tirado do saldo.
  if (registro.descontou !== false) est.saldo = { valor: est.saldo.valor + registro.valor, em: chave(hoje) };
  delete est.pagos[item.id];
  if (item.tipo === "fatura") {
    est.faturas[item.cartaoId] ??= {};
    est.faturas[item.cartaoId][item.venc] = (est.faturas[item.cartaoId][item.venc] ?? 0) + registro.valor;
    est.faturasAnteriores ??= {};
    est.faturasAnteriores[item.cartaoId] ??= {};
    est.faturasAnteriores[item.cartaoId][item.venc] = registro.anterior ?? 0;
  }
  if (item.tipo === "reserva") est.reserva = (est.reserva ?? 0) - registro.valor;
  if (item.tipo === "investir") est.investido = (est.investido ?? 0) - registro.valor;
  return { config: cfg, estado: est };
}

/** "Caiu o Salário? R$ 1.800" → soma no saldo e lembra que esse já foi recebido. */
export function receber({ estado, pagamento, valor, hoje }) {
  const est = structuredClone(estado);
  est.saldo = { valor: est.saldo.valor + valor, em: chave(hoje) };
  est.recebidos[chaveRecebimento(pagamento)] = { valor, em: chave(hoje) };
  return est;
}

/** "Ajustar saldo": o banco mostra outro valor? O do banco manda. */
export function ajustarSaldo({ estado, valor, hoje }) {
  const est = structuredClone(estado);
  est.saldo = { valor, em: chave(hoje) };
  return est;
}

/**
 * Valor "de antes do app" numa fatura de qualquer mês (as parcelas que a pessoa já
 * sabia, como na planilha). O total da fatura = compras do app + esse valor, então
 * trocamos só a parte antiga e mantemos as compras do app.
 */
export function definirAnterior({ estado, cartaoId, venc, valor }) {
  const est = structuredClone(estado);
  est.faturas[cartaoId] ??= {};
  est.faturasAnteriores ??= {};
  est.faturasAnteriores[cartaoId] ??= {};
  const antes = est.faturasAnteriores[cartaoId][venc] ?? 0;
  est.faturas[cartaoId][venc] = (est.faturas[cartaoId][venc] ?? 0) - antes + valor;
  est.faturasAnteriores[cartaoId][venc] = valor;
  return est;
}
