// Melhorias de 17/12: parcela repetida, mover vencimento, metas por período. Valores inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarData } from "../js/datas.js";
import { somarAnterior, moverVencimento, marcarPago } from "../js/acoes.js";
import { itensAPagar, eventosFuturos } from "../js/projecao.js";
import { adicionarLancamento } from "../js/lancamentos.js";
import { estadoVazio } from "../js/armazenamento.js";

const base = { seNaoForDiaUtil: "antecipa", inicio: null, fim: null, ajustes: {} };
const cartao = { id: "c1", nome: "Cartão A", fechamento: 29, vencimento: 5 };
const config = {
  pagamentos: [
    { ...base, id: "adi", nome: "Adiantamento", tipo: "dia_fixo", dia: 15, valor: 100000 },
    { ...base, id: "sal", nome: "Salário", tipo: "ultimo_dia", valor: 150000 },
  ],
  contasFixas: [], cartoes: [cartao],
  metas: { guardar: 20000, investir: 10000, pagamentoId: "sal", reservaPrimeiro: true, reservaAlvo: 50000 },
};
const hoje = criarData(2026, 12, 16);
const est0 = () => ({ ...estadoVazio(), saldo: { valor: 1000, em: "2026-12-16" }, usaDesde: "2026-12-16",
  recebidos: { "adi:2026-12-15": { valor: 1, em: "2026-12-15" } } });

test("somarAnterior soma (duas compras antigas na mesma fatura)", () => {
  let e = somarAnterior({ estado: est0(), cartaoId: "c1", venc: "2027-02-05", valor: 3000 });
  e = somarAnterior({ estado: e, cartaoId: "c1", venc: "2027-02-05", valor: 2000 });
  assert.equal(e.faturas.c1["2027-02-05"], 5000);
  assert.equal(e.faturasAnteriores.c1["2027-02-05"], 5000);
});

test("moverVencimento: fatura, antigas, paga e parcelas vão para o dia novo", () => {
  let e = adicionarLancamento({ config, estado: est0(), dados: {
    id: "l1", tipo: "gasto", data: "2026-12-16", valor: 6000, categoria: "X", forma: "credito", cartaoId: "c1", nParcelas: 2 } });
  e = somarAnterior({ estado: e, cartaoId: "c1", venc: "2027-01-05", valor: 1000 });
  e.pagos["fatura:c1:2026-12-05"] = { valor: 500, em: "2026-12-05" };
  const m = moverVencimento({ estado: e, cartaoId: "c1", antigo: cartao, novo: { ...cartao, vencimento: 4 } });
  assert.deepEqual(m.faturas.c1, { "2027-01-04": 4000, "2027-02-04": 3000 });
  assert.deepEqual(m.faturasAnteriores.c1, { "2027-01-04": 1000 });
  assert.ok(m.pagos["fatura:c1:2026-12-04"] && !m.pagos["fatura:c1:2026-12-05"]);
  assert.deepEqual(m.lancamentos[0].parcelas.map((p) => p.fatura), ["2027-01-04", "2027-02-04"]);
});

test("moverVencimento: vencimento que passa a cair no mesmo mês do fechamento", () => {
  // fecha 29, vence 5 → vence 31: a fatura que fechava em dez/29 agora vence dez/31.
  const e = adicionarLancamento({ config, estado: est0(), dados: {
    id: "l1", tipo: "gasto", data: "2026-12-16", valor: 6000, categoria: "X", forma: "credito", cartaoId: "c1", nParcelas: 2 } });
  const novo = { ...cartao, vencimento: 31 };
  const m = moverVencimento({ estado: e, cartaoId: "c1", antigo: cartao, novo });
  assert.deepEqual(Object.keys(m.faturas.c1), ["2026-12-31", "2027-01-31"]);
  // é exatamente onde uma compra nova cairia com os dias novos
  const outra = adicionarLancamento({ config: { ...config, cartoes: [novo] }, estado: m, dados: {
    id: "l2", tipo: "gasto", data: "2026-12-17", valor: 100, categoria: "X", forma: "credito", cartaoId: "c1" } });
  assert.equal(outra.faturas.c1["2026-12-31"], 3100);
});

test("moverVencimento: mudou o fechamento", () => {
  // fecha 29 → 10, vence 5 → 20: a de jan/05 (fechou dez/29) vira a que fecha dez/10 → vence dez/20.
  const e = { ...est0(), faturas: { c1: { "2027-01-05": 5000 } } };
  const m = moverVencimento({ estado: e, cartaoId: "c1", antigo: cartao, novo: { ...cartao, fechamento: 10, vencimento: 20 } });
  assert.deepEqual(m.faturas.c1, { "2026-12-20": 5000 });
});

test("metas aparecem em todos os períodos, com 'reserva primeiro' até completar", () => {
  const itens = itensAPagar({ config, estado: est0(), hoje, ate: criarData(2027, 3, 1) });
  const metas = itens.filter((i) => i.tipo === "reserva" || i.tipo === "investir");
  assert.deepEqual(metas.map((m) => `${m.id} ${m.valor}`), [
    "meta:reserva:2026-12-31 30000",
    "meta:reserva:2027-01-29 20000",   // falta só 20000 para completar 50000
    "meta:investir:2027-02-26 30000",  // reserva completa: tudo vira investimento
  ]);
});

test("meta paga sai da conta do dia e aparece marcada na lista", () => {
  const item = { id: "meta:reserva:2026-12-31", tipo: "reserva", valor: 30000 };
  const { estado } = marcarPago({ config, estado: est0(), item, hoje, descontar: true });
  assert.equal(estado.reserva, 30000);
  const ev = eventosFuturos({ config, estado, hoje, ate: criarData(2027, 1, 30) });
  assert.ok(!ev.some((e) => e.id === "meta:reserva:2026-12-31"));
  const itens = itensAPagar({ config, estado, hoje, ate: criarData(2027, 1, 30) });
  assert.equal(itens.find((i) => i.id === "meta:reserva:2026-12-31").pago, true);
});

test("gasto rápido: só o que repetiu 2+ vezes nos últimos 60 dias, mais usados primeiro", async () => {
  const { atalhos } = await import("../js/rapido.js");
  const g = (data, descricao, valor, extra = {}) => ({ tipo: "gasto", data, categoria: "Comida", descricao, valor, forma: "debito", ...extra });
  const estado = { ...estadoVazio(), lancamentos: [
    g("2026-12-01", "Café", 800), g("2026-12-05", "Café", 800), g("2026-12-10", "Café", 800),
    g("2026-12-02", "Ônibus", 500), g("2026-12-12", "Ônibus", 500),
    g("2026-12-03", "Café", 900),                                  // valor diferente: outro
    g("2026-09-01", "Antigo", 100), g("2026-09-02", "Antigo", 100), // mais de 60 dias
    g("2026-12-04", "Sofá", 90000, { parcelas: [{}, {}] }), g("2026-12-06", "Sofá", 90000, { parcelas: [{}, {}] }),
  ] };
  const a = atalhos({ estado, hoje });
  assert.deepEqual(a.map((x) => `${x.nome} ${x.dados.valor} ${x.vezes}`), ["Café 800 3", "Ônibus 500 2"]);
});

test("lembrete de backup: 7 dias sem nunca baixar, 30 dias depois do último, 'depois' cala 7 dias", async () => {
  const { precisaBackup } = await import("../js/armazenamento.js");
  const d = (s) => new Date(`${s}T00:00:00`);
  assert.equal(precisaBackup({ usaDesde: "2026-12-16" }, d("2026-12-20")), false);
  assert.equal(precisaBackup({ usaDesde: "2026-12-16" }, d("2026-12-23")), true);
  assert.equal(precisaBackup({ usaDesde: "2026-12-16", ultimoBackup: "2026-12-23" }, d("2027-01-21")), false);
  assert.equal(precisaBackup({ usaDesde: "2026-12-16", ultimoBackup: "2026-12-23" }, d("2027-01-22")), true);
  assert.equal(precisaBackup({ usaDesde: "2026-12-16", backupAdiado: "2026-12-23" }, d("2026-12-29")), false);
});

test("resumo do mês: entradas, dia a dia, contas, guardado e % de economia", async () => {
  const { resumoDoMes, resumoDoAno } = await import("../js/resumo.js");
  const estado = { ...estadoVazio(),
    lancamentos: [
      { tipo: "entrada", data: "2026-12-18", valor: 50000 },
      { tipo: "gasto", data: "2026-12-10", valor: 3000 },
      { tipo: "gasto", data: "2026-11-30", valor: 9999 },
      { tipo: "gasto", forma: "credito", data: "2026-12-11", valor: 7000 },
    ],
    recebidos: { "sal:2026-12-31": { valor: 150000, em: "2026-12-31" }, "prog:x": { valor: 50000, em: "2026-12-18" },
                 "adi:2026-12-15": { valor: 0, em: "2026-12-16", naConfiguracao: true } },
    pagos: { "conta:a:2026-12-15": { valor: 40000, em: "2026-12-16" }, "meta:reserva:2026-12-31": { valor: 20000, em: "2026-12-31" },
             "fatura:c1:2027-01-05": { valor: 10000, em: "2027-01-04" } },
  };
  const r = resumoDoMes({ estado, anoMes: "2026-12" });
  assert.deepEqual([r.entradas, r.diaADia, r.credito, r.contas, r.faturas, r.guardado], [200000, 3000, 7000, 40000, 0, 20000]);
  // a fatura paga em janeiro conta em janeiro, separada das contas (não soma com a compra no crédito)
  assert.equal(resumoDoMes({ estado, anoMes: "2027-01" }).faturas, 10000);
  assert.equal(r.economia, 0.1);
  const ano = resumoDoAno({ estado, ano: 2026 });
  assert.equal(ano.meses.length, 12);
  assert.equal(ano.total.diaADia, 12999);
});
