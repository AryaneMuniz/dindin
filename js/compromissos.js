// compromissos.js — o que ainda vai sair do saldo antes do próximo pagamento.
// Função pura (sem tela), igual ao calculo.js: entra config + estado + datas, sai uma lista.
//
// Três tipos de compromisso:
//  - conta fixa: se a conta está ligada a um pagamento ("pago o aluguel com o adiantamento"),
//    ela aparece no período aberto por esse pagamento, não importa o dia do vencimento.
//    Sem ligação, aparece se vencer dentro do período.
//  - fatura: dinheiro do crédito já gasto = "separado para a fatura". Conta SEMPRE até
//    ser paga, mesmo que vença depois do próximo pagamento — o dinheiro já foi.
//  - meta: guardar / investir, no período do pagamento escolhido para isso.

import { chave, criarData, somarDias, ultimoDiaDoMes } from "./datas.js";

/** A primeira data >= `de` em que cai o "dia X" de um mês (dia 31 em mês curto = último dia). */
export function proximoDiaDoMes(dia, de) {
  for (let i = 0; i < 3; i++) {
    const inicioDoMes = new Date(de.getFullYear(), de.getMonth() + i, 1);
    const ano = inicioDoMes.getFullYear();
    const mes = inicioDoMes.getMonth() + 1;
    const data = criarData(ano, mes, Math.min(dia, ultimoDiaDoMes(ano, mes)));
    if (data >= de) return data;
  }
  return null;
}

export function reservaCompleta(config, estado) {
  const alvo = config.metas?.reservaAlvo ?? 0;
  return alvo > 0 && (estado.reserva ?? 0) >= alvo;
}

/**
 * @returns {Array<{id, tipo, nome, valor, data, pago, cartaoId?}>}
 *   tipo: "conta" | "fatura" | "reserva" | "investir"
 */
export function listarCompromissos({ config, estado, hoje, atual, proximo }) {
  const ate = somarDias(proximo.data, -1); // véspera do próximo pagamento
  const inicioPeriodo = atual ? atual.data : hoje;
  const pagos = estado.pagos ?? {};
  const lista = [];

  // ---- contas fixas ----
  for (const conta of config.contasFixas ?? []) {
    let data, id;
    if (conta.pagamentoId) {
      if (!atual || atual.regra.id !== conta.pagamentoId) continue;
      data = proximoDiaDoMes(conta.dia, atual.data);
      id = `conta:${conta.id}:${chave(atual.data)}`; // uma vez por período
    } else {
      data = proximoDiaDoMes(conta.dia, inicioPeriodo);
      if (!data || data > ate) continue;
      id = `conta:${conta.id}:${chave(data)}`; // uma vez por vencimento
    }
    const pago = pagos[id];
    lista.push({ id, tipo: "conta", nome: conta.nome, valor: pago ? pago.valor : conta.valor, data, pago: Boolean(pago) });
  }

  // ---- faturas ----
  for (const cartao of config.cartoes ?? []) {
    const data = proximoDiaDoMes(cartao.vencimento, hoje);
    const id = `fatura:${cartao.id}:${chave(data)}`;
    const pago = pagos[id];
    if (!pago && !(cartao.fatura > 0)) continue; // fatura zerada não é compromisso
    lista.push({
      id, tipo: "fatura", nome: `Fatura ${cartao.nome}`, cartaoId: cartao.id,
      valor: pago ? pago.valor : cartao.fatura, data, pago: Boolean(pago),
    });
  }

  // ---- metas (guardar / investir) ----
  const metas = config.metas ?? {};
  if (atual && metas.pagamentoId && metas.pagamentoId === atual.regra.id) {
    const guardar = metas.guardar ?? 0;
    const investir = metas.investir ?? 0;
    const sufixo = chave(atual.data);
    const completa = reservaCompleta(config, estado);
    const metaItem = (tipo, nome, valor) => {
      const id = `meta:${tipo}:${sufixo}`;
      const pago = pagos[id];
      if (pago || valor > 0) {
        lista.push({ id, tipo, nome, valor: pago ? pago.valor : valor, data: atual.data, pago: Boolean(pago) });
      }
    };
    if (metas.reservaPrimeiro && (metas.reservaAlvo ?? 0) > 0 && !completa) {
      // Reserva primeiro: tudo (guardar + investir) vai para a reserva, até completar.
      const falta = metas.reservaAlvo - (estado.reserva ?? 0);
      metaItem("reserva", "Guardar na reserva", Math.min(guardar + investir, falta));
    } else if (metas.reservaPrimeiro && completa) {
      // Reserva completa: o que ia para ela passa a ser investido.
      metaItem("investir", "Investir", guardar + investir);
    } else {
      metaItem("reserva", "Guardar", guardar);
      metaItem("investir", "Investir", investir);
    }
  }

  return lista.sort((a, b) => a.data - b.data);
}

/** Soma só o que ainda NÃO foi pago. */
export function totalPendente(lista) {
  return lista.filter((c) => !c.pago).reduce((soma, c) => soma + c.valor, 0);
}
