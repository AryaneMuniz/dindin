// Fatura de ANTES do app fica com o pagamento que paga a fatura (valores inventados).
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarData, pagamentoAtual, proximoPagamento } from "../js/datas.js";
import { listarCompromissos, totalPendente } from "../js/compromissos.js";
import { marcarPago, desmarcarPago } from "../js/acoes.js";
import { adicionarLancamento } from "../js/lancamentos.js";
import { estadoVazio, migrarAnteriores } from "../js/armazenamento.js";

const base = { seNaoForDiaUtil: "antecipa", inicio: null, fim: null, ajustes: {} };
const config = {
  pagamentos: [
    { ...base, id: "adi", nome: "Adiantamento", tipo: "dia_fixo", dia: 15, valor: 100000 },
    { ...base, id: "sal", nome: "Salário", tipo: "ultimo_dia", valor: 150000 },
  ],
  contasFixas: [], metas: {},
  cartoes: [{ id: "san", nome: "Cartão A", fechamento: 28, vencimento: 5, pagamentoId: null }],
};
const estadoComFatura = () => ({
  ...estadoVazio(),
  saldo: { valor: 1000, em: "2026-12-16" },
  faturas: { san: { "2027-01-05": 80000 } },
  faturasAnteriores: { san: { "2027-01-05": 80000 } },
});

function lista(estado, hoje) {
  const atual = pagamentoAtual(config.pagamentos, hoje);
  const proximo = proximoPagamento(config.pagamentos, hoje);
  return listarCompromissos({ config, estado, hoje, atual, proximo });
}

test("dia 16/12: fatura de antes do app (vence 05/01) não pesa no adiantamento", () => {
  const l = lista(estadoComFatura(), criarData(2026, 12, 16));
  const f = l.find((c) => c.tipo === "fatura");
  assert.equal(f.total, 80000);
  assert.equal(f.fora, 80000);
  assert.equal(totalPendente(l), 0);
});

test("a partir do salário (31/12) ela passa a contar", () => {
  const l = lista(estadoComFatura(), criarData(2027, 1, 2));
  assert.equal(totalPendente(l), 80000);
});

test("compra lançada no app continua pesando agora, mesmo na mesma fatura", () => {
  const dia16 = criarData(2026, 12, 16);
  const est = adicionarLancamento({
    config, estado: estadoComFatura(),
    dados: { id: "g", tipo: "gasto", data: "2026-12-16", valor: 5000, categoria: "Mercado", forma: "credito", cartaoId: "san" },
  });
  const f = lista(est, dia16).find((c) => c.tipo === "fatura");
  assert.equal(f.total, 85000);
  assert.equal(f.valor, 5000, "só a compra do app pesa agora");
});

test("cartão ligado ao Adiantamento: a fatura antiga pesa já neste período", () => {
  const cfg = { ...config, cartoes: [{ ...config.cartoes[0], pagamentoId: "adi" }] };
  const hoje = criarData(2026, 12, 16);
  const l = listarCompromissos({
    config: cfg, estado: estadoComFatura(), hoje,
    atual: pagamentoAtual(cfg.pagamentos, hoje), proximo: proximoPagamento(cfg.pagamentos, hoje),
  });
  assert.equal(totalPendente(l), 80000);
});

test("pagar a fatura tira o TOTAL do saldo; desmarcar devolve as duas partes", () => {
  const hoje = criarData(2026, 12, 16);
  const est0 = { ...estadoComFatura(), saldo: { valor: 200000, em: null } };
  const f = lista(est0, hoje).find((c) => c.tipo === "fatura");
  const pago = marcarPago({ config, estado: est0, item: f, hoje });
  assert.equal(pago.estado.saldo.valor, 200000 - 80000);
  assert.equal(pago.estado.faturas.san["2027-01-05"], 0);
  const desfeito = desmarcarPago({ ...pago, item: f, hoje });
  assert.equal(desfeito.estado.saldo.valor, 200000);
  assert.equal(desfeito.estado.faturasAnteriores.san["2027-01-05"], 80000);
});

test("migração: o que não veio de lançamento vira 'de antes do app'", () => {
  const est = {
    ...estadoVazio(),
    faturas: { san: { "2027-01-05": 85000 } },
    lancamentos: [{ id: "g", tipo: "gasto", forma: "credito", cartaoId: "san", parcelas: [{ fatura: "2027-01-05", valor: 5000 }] }],
  };
  migrarAnteriores(est);
  assert.equal(est.faturasAnteriores.san["2027-01-05"], 80000);
});
