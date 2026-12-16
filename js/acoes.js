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

export function marcarPago({ config, estado, item, hoje }) {
  const cfg = structuredClone(config);
  const est = structuredClone(estado);
  est.saldo = { valor: est.saldo.valor - item.valor, em: chave(hoje) };
  est.pagos[item.id] = { valor: item.valor, em: chave(hoje) };
  if (item.tipo === "fatura") {
    const cartao = cfg.cartoes.find((c) => c.id === item.cartaoId);
    if (cartao) cartao.fatura = 0; // fatura paga começa do zero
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
  est.saldo = { valor: est.saldo.valor + registro.valor, em: chave(hoje) };
  delete est.pagos[item.id];
  if (item.tipo === "fatura") {
    const cartao = cfg.cartoes.find((c) => c.id === item.cartaoId);
    if (cartao) cartao.fatura = (cartao.fatura ?? 0) + registro.valor;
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
