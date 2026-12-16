// acoes.js — o que acontece com o dinheiro quando a pessoa toca em algo.
// Funções puras: recebem config/estado e devolvem CÓPIAS novas (structuredClone),
// sem mexer no original. Assim dá para testar e não tem efeito escondido.
//
// A regra de ouro: marcar algo como pago tira o valor do SALDO e tira o compromisso
// da lista ao mesmo tempo. Então o "dinheiro livre" não muda — a conta já estava
// reservada. (É o mesmo truque da fatura que conversamos.)

import { chave, lerChave, somarDias, criarData, ultimoDiaDoMes, proximoDiaDoMes } from "./datas.js";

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
  const antes = est.pagos[item.id];
  // Fatura já paga que recebeu compras depois: o novo pagamento SOMA ao anterior.
  if (antes && item.tipo === "fatura") {
    antes.descontado = jaDescontado(antes) + (descontar ? valorPago : 0);
    antes.valor += valorPago;
    antes.em = chave(hoje);
    est.faturas[item.cartaoId][item.venc] = 0;
    return { config: cfg, estado: est };
  }
  est.pagos[item.id] = { valor: valorPago, em: chave(hoje), descontou: descontar, descontado: descontar ? valorPago : 0 };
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
  if (item.tipo === "objetivo") {
    const o = item.id.split(":")[1];
    est.objetivos = { ...(est.objetivos ?? {}), [o]: (est.objetivos?.[o] ?? 0) + item.valor };
  }
  return { config: cfg, estado: est };
}

/** Quanto do pagamento saiu do saldo (registros antigos só tinham "descontou"). */
const jaDescontado = (r) => r.descontado ?? (r.descontou !== false ? r.valor : 0);

/** Desfaz o "paguei" (tocou sem querer). Usa o valor que foi gravado na hora. */
export function desmarcarPago({ config, estado, item, hoje }) {
  const registro = estado.pagos[item.id];
  if (!registro) return { config, estado };
  const cfg = structuredClone(config);
  const est = structuredClone(estado);
  // Só devolve ao saldo se, na hora do "paguei", tinha tirado do saldo.
  const devolver = jaDescontado(registro);
  if (devolver) est.saldo = { valor: est.saldo.valor + devolver, em: chave(hoje) };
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
  if (item.tipo === "objetivo") {
    const o = item.id.split(":")[1];
    est.objetivos = { ...(est.objetivos ?? {}), [o]: (est.objetivos?.[o] ?? 0) - registro.valor };
  }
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
 * "Ajustar saldo" quando algum pagamento ainda não foi confirmado: o saldo do banco
 * pode JÁ ter o salário dentro. Os que a pessoa marcar como "já entrou" ficam recebidos
 * (sem somar de novo) e o saldo vira exatamente o digitado. Serve também para o
 * pagamento que caiu ANTES do dia (ele não entra de novo quando o dia chegar).
 * @param pagamentos  pagamentos ({data, original, regra}) que já estão nesse saldo
 * @param programadas entradas programadas ({id, nome, valor}) que já estão nesse saldo
 */
export function ajustarComRecebidos({ estado, valor, hoje, pagamentos = [], programadas = [], novoId }) {
  const est = structuredClone(estado);
  const k = chave(hoje);
  for (const p of pagamentos) {
    est.recebidos[chaveRecebimento(p)] = { valor: p.regra.valor ?? 0, em: k, noAjuste: true };
  }
  for (const e of programadas) {
    // vira lançamento de entrada (aparece no resumo do mês), como no "caiu?"
    est.lancamentos.push({ id: novoId(), tipo: "entrada", data: k, valor: e.valor, descricao: e.nome,
                           origem: `prog:${e.id}`, criadoEm: new Date().toISOString() });
    est.recebidos[`prog:${e.id}`] = { valor: e.valor, em: k };
  }
  est.saldo = { valor, em: k };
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

/** "+ parcela de compra antiga": SOMA na parte de antes do app (pode haver várias compras
 *  antigas na mesma fatura). Para trocar o valor, é o definirAnterior. */
export function somarAnterior({ estado, cartaoId, venc, valor }) {
  const atual = estado.faturasAnteriores?.[cartaoId]?.[venc] ?? 0;
  return definirAnterior({ estado, cartaoId, venc, valor: atual + valor });
}

/**
 * Mudou o fechamento ou o vencimento do cartão: cada fatura vai para a data nova.
 * Quem manda é o FECHAMENTO: a fatura que fechava em dez/29 continua sendo a que fecha
 * em dezembro (no dia novo), e vence no 1º dia de vencimento depois dele. Assim funciona
 * até quando o vencimento passa para o mês seguinte (fecha 29, vence 31 → 5).
 * Move junto: o total, a parte de antes do app, a marca de "paga" e as parcelas
 * gravadas nas compras. Nada fica para trás na data antiga.
 */
export function moverVencimento({ estado, cartaoId, antigo, novo }) {
  const est = structuredClone(estado);
  const diaNoMes = (a, m, d) => criarData(a, m, Math.min(d, ultimoDiaDoMes(a, m)));
  const novaChave = (k) => {
    const venc = lerChave(k);
    // o último fechamento (regra antiga) antes desse vencimento
    let a = venc.getFullYear(), m = venc.getMonth() + 1;
    if (diaNoMes(a, m, antigo.fechamento) >= venc && --m === 0) { m = 12; a--; }
    const fecha = diaNoMes(a, m, novo.fechamento); // mesmo mês, dia novo
    return chave(proximoDiaDoMes(novo.vencimento, somarDias(fecha, 1)));
  };
  const moverMapa = (mapa) => {
    if (!mapa) return mapa;
    const novo = {};
    for (const [k, v] of Object.entries(mapa)) novo[novaChave(k)] = (novo[novaChave(k)] ?? 0) + v;
    return novo;
  };
  if (est.faturas?.[cartaoId]) est.faturas[cartaoId] = moverMapa(est.faturas[cartaoId]);
  if (est.faturasAnteriores?.[cartaoId]) est.faturasAnteriores[cartaoId] = moverMapa(est.faturasAnteriores[cartaoId]);
  const prefixo = `fatura:${cartaoId}:`;
  for (const id of Object.keys(est.pagos ?? {})) {
    if (!id.startsWith(prefixo)) continue;
    const novoId = prefixo + novaChave(id.slice(prefixo.length));
    if (novoId === id) continue;
    est.pagos[novoId] = est.pagos[id];
    delete est.pagos[id];
  }
  for (const l of est.lancamentos ?? []) {
    if (l.cartaoId !== cartaoId) continue;
    for (const p of l.parcelas ?? []) p.fatura = novaChave(p.fatura);
  }
  return est;
}
