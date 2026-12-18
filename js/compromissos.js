// compromissos.js — o que ainda vai sair do saldo antes do próximo pagamento.
// Função pura (sem tela), igual ao calculo.js: entra config + estado + datas, sai uma lista.
//
// Três tipos de compromisso:
//  - conta fixa: se a conta está ligada a um pagamento ("pago o aluguel com o adiantamento"),
//    ela aparece no período aberto por esse pagamento, não importa o dia do vencimento.
//    Sem ligação, aparece se vencer dentro do período.
//  - fatura: compra no crédito lançada no app = "separado para a fatura". Conta até ser
//    paga, mesmo que vença depois do próximo pagamento — o dinheiro já foi.
//    O que já estava na fatura ANTES do app fica com o pagamento que paga a fatura.
//  - meta: guardar / investir, no período do pagamento escolhido para isso.

import { chave, lerChave, somarDias, proximoDiaDoMes, proximoVencimentoDaConta } from "./datas.js";
import { faturaAtual } from "./cartoes.js";

export { proximoDiaDoMes }; // continua disponível por aqui (testes antigos usam)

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
      data = proximoVencimentoDaConta(conta, atual.data);
      id = `conta:${conta.id}:${chave(atual.data)}`; // uma vez por período
    } else {
      data = proximoVencimentoDaConta(conta, inicioPeriodo);
      if (!data || data > ate) continue;
      id = `conta:${conta.id}:${chave(data)}`; // uma vez por vencimento
    }
    const pago = pagos[id];
    lista.push({ id, tipo: "conta", nome: conta.nome, valor: pago ? pago.valor : conta.valor, data, pago: Boolean(pago) });
  }

  // ---- faturas ----
  // Cada fatura é guardada pelo vencimento: estado.faturas[cartaoId]["2027-01-10"] = total.
  // Contam as faturas até a ATUAL (inclusive as fechadas e ainda não pagas).
  // As depois dela só têm parcelas futuras: aparecem à parte, não pesam no dia a dia.
  //
  // Dentro de uma fatura há duas partes:
  //  - compras lançadas NO APP: já pesaram no dia da compra → ficam separadas agora.
  //  - compras de ANTES do app (o valor digitado na configuração, guardado em
  //    estado.faturasAnteriores): não foram separadas de dinheiro nenhum, então ficam
  //    com o pagamento que paga a fatura — o escolhido no cartão, ou, sem escolha,
  //    o período em que a fatura vence.
  for (const cartao of config.cartoes ?? []) {
    const limite = faturaAtual(cartao, hoje);
    const anteriores = estado.faturasAnteriores?.[cartao.id] ?? {};
    for (const [venc, total] of Object.entries(estado.faturas?.[cartao.id] ?? {})) {
      if (venc > limite) continue;
      const id = `fatura:${cartao.id}:${venc}`;
      const pago = pagos[id];
      const base = { id, tipo: "fatura", nome: `Fatura ${cartao.nome}`, cartaoId: cartao.id, venc, data: lerChave(venc) };
      if (pago) {
        if (venc >= chave(inicioPeriodo)) lista.push({ ...base, valor: pago.valor, total: pago.valor, fora: 0, pago: true });
        continue;
      }
      if (!(total > 0)) continue;
      const anterior = Math.min(anteriores[venc] ?? 0, total);
      const destePeriodo = cartao.pagamentoId
        ? atual?.regra.id === cartao.pagamentoId
        : venc <= chave(ate);
      const fora = destePeriodo ? 0 : anterior;
      lista.push({ ...base, valor: total - fora, total, fora, pago: false });
    }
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

/**
 * Entradas programadas (13º, restituição, um freela combinado...) ainda não recebidas.
 * Cada uma: { id, nome, valor, data: "2026-12-18", contarAntes }.
 *  - vencida: a data já chegou → o app pergunta "caiu?"
 *  - contando: a pessoa pediu para já contar no "pode gastar" E ela cai antes do
 *    próximo pagamento (dinheiro que só chega depois não ajuda o período atual).
 */
export function entradasAReceber({ config, estado, hoje, proximo }) {
  return (config.entradasProgramadas ?? [])
    .filter((e) => !estado.recebidos?.[`prog:${e.id}`])
    .map((e) => {
      const data = lerChave(e.data);
      return { ...e, dataObj: data, vencida: data <= hoje, contando: Boolean(e.contarAntes) && data < proximo.data };
    })
    .sort((a, b) => a.dataObj - b.dataObj);
}
