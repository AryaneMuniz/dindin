// Projeção ("extrato do futuro") e lista de faturas por mês. Valores inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarData } from "../js/datas.js";
import { projetar, eventosFuturos, podeGastar, itensAPagar, agruparPorPagamento, listarFaturas, fechamentoDaFatura, vencimentoNoMes, mediaDiaria } from "../js/projecao.js";
import { definirAnterior, marcarPago } from "../js/acoes.js";
import { adicionarLancamento } from "../js/lancamentos.js";
import { estadoVazio } from "../js/armazenamento.js";

const base = { seNaoForDiaUtil: "antecipa", inicio: null, fim: null, ajustes: {} };
const cartao = { id: "c1", nome: "Cartão A", fechamento: 28, vencimento: 5, pagamentoId: null };
const config = {
  pagamentos: [
    { ...base, id: "adi", nome: "Adiantamento", tipo: "dia_fixo", dia: 15, valor: 100000 },
    { ...base, id: "sal", nome: "Salário", tipo: "ultimo_dia", valor: 150000 },
  ],
  contasFixas: [
    { id: "alu", nome: "Aluguel", valor: 50000, dia: 21, pagamentoId: "adi" },
    { id: "luz", nome: "Luz", valor: 10000, dia: 5, pagamentoId: null },
  ],
  metas: { guardar: 20000, investir: 0, pagamentoId: "sal" },
  cartoes: [cartao],
  entradasProgramadas: [{ id: "p1", nome: "Extra", valor: 30000, data: "2026-12-18", contarAntes: false }],
};
const hoje = criarData(2026, 12, 16); // período do adiantamento (15/12)
const estadoBase = () => ({
  ...estadoVazio(),
  saldo: { valor: 5000, em: "2026-12-16" },
  recebidos: { "adi:2026-12-15": { valor: 100000, em: "2026-12-15" } },
  pagos: { "conta:alu:2026-12-15": { valor: 50000, em: "2026-12-15", descontou: false } },
  faturas: { c1: { "2027-01-05": 40000, "2027-02-05": 3000 } },
  faturasAnteriores: { c1: { "2027-01-05": 40000, "2027-02-05": 3000 } },
});

test("eventos: aluguel já pago não entra; luz 05/01; salário 31/12; fatura 05/01", () => {
  const ev = eventosFuturos({ config, estado: estadoBase(), hoje, ate: criarData(2027, 1, 31) });
  const nomes = ev.map((e) => `${e.data.getDate()}/${e.data.getMonth() + 1} ${e.nome} ${e.valor}`);
  assert.deepEqual(nomes, [
    "18/12 Extra 30000",
    "31/12 Salário 150000",
    "31/12 Guardar -20000",
    "5/1 Luz -10000",
    "5/1 Fatura Cartão A -40000",
    "15/1 Adiantamento 100000",
    "21/1 Aluguel -50000", // ligada ao adiantamento: sai no vencimento (21), dentro do período
    "29/1 Salário 150000", // 31/01/2027 é domingo → antecipa para sexta 29
    "29/1 Guardar -20000",
  ]);
});

test("projeção: saldo passa de um mês para o outro, como na planilha", () => {
  const r = projetar({ config, estado: estadoBase(), hoje, ate: criarData(2027, 1, 31) });
  const [dez, jan] = r.meses;
  assert.equal(dez.saldoInicio, 5000);
  assert.equal(dez.entradas, 180000);
  assert.equal(dez.saidas, 20000);
  assert.equal(dez.saldoFim, 165000);
  assert.equal(jan.saldoInicio, 165000);
  assert.equal(jan.saldoFim, 165000 + 250000 - 120000);
  assert.equal(r.saldoFinal, jan.saldoFim);
  assert.equal(r.menor, 5000);
});

test("gasto do dia a dia sai a partir de amanhã", () => {
  const r = projetar({ config, estado: estadoBase(), hoje, ate: criarData(2026, 12, 20), gastoDiario: 1000 });
  assert.equal(r.meses[0].diaADia, 4000); // 17, 18, 19, 20
  assert.equal(r.saldoFinal, 5000 + 30000 - 4000);
  assert.equal(r.menor, 4000); // dia 17 (no dia 18 o Extra entra)
});

test("pagamento do período ainda não confirmado entra hoje, marcado", () => {
  const est = estadoBase();
  est.recebidos = {};
  const ev = eventosFuturos({ config, estado: est, hoje, ate: criarData(2026, 12, 17) });
  assert.equal(ev[0].nome, "Adiantamento");
  assert.equal(ev[0].aConfirmar, true);
  assert.equal(ev[0].data.getDate(), 16);
});

test("fatura paga sai da projeção", () => {
  const est = estadoBase();
  const item = { id: "fatura:c1:2027-01-05", tipo: "fatura", cartaoId: "c1", venc: "2027-01-05", valor: 40000, total: 40000 };
  const { estado } = marcarPago({ config, estado: est, item, hoje, descontar: false });
  const ev = eventosFuturos({ config, estado, hoje, ate: criarData(2027, 1, 31) });
  assert.ok(!ev.some((e) => e.tipo === "fatura"));
});

test("faturas por mês: compras do app + de antes do app, situação", () => {
  let est = estadoBase();
  est = adicionarLancamento({ config, estado: est, dados: {
    id: "l1", tipo: "gasto", data: "2026-12-16", valor: 9000, categoria: "Mercado", descricao: "feira",
    forma: "credito", cartaoId: "c1", nParcelas: 3 } });
  const f = listarFaturas({ config, estado: est, hoje });
  assert.deepEqual(f.map((x) => [x.venc, x.total, x.doApp, x.anterior, x.situacao]), [
    ["2027-01-05", 43000, 3000, 40000, "aberta"],
    ["2027-02-05", 6000, 3000, 3000, "aberta"],
    ["2027-03-05", 3000, 3000, 0, "aberta"],
  ]);
  assert.equal(f[1].compras[0].parcela, 2);
  assert.equal(f[1].compras[0].de, 3);
});

test("fechamento da fatura e vencimento num mês", () => {
  const fecha = fechamentoDaFatura(cartao, criarData(2027, 1, 5));
  assert.equal(fecha.getDate(), 28);
  assert.equal(fecha.getMonth() + 1, 12);
  assert.equal(vencimentoNoMes(cartao, "2027-04"), "2027-04-05");
  assert.equal(vencimentoNoMes({ ...cartao, vencimento: 31 }, "2027-02"), "2027-02-28");
  const f = listarFaturas({ config, estado: estadoBase(), hoje: criarData(2026, 12, 29) });
  assert.equal(f[0].situacao, "fechada");
});

test("definirAnterior troca só a parte de antes do app", () => {
  let est = adicionarLancamento({ config, estado: estadoBase(), dados: {
    id: "l1", tipo: "gasto", data: "2026-12-16", valor: 2000, categoria: "X", forma: "credito", cartaoId: "c1" } });
  est = definirAnterior({ estado: est, cartaoId: "c1", venc: "2027-01-05", valor: 10000 });
  assert.equal(est.faturas.c1["2027-01-05"], 12000);
  assert.equal(est.faturasAnteriores.c1["2027-01-05"], 10000);
  est = definirAnterior({ estado: est, cartaoId: "c1", venc: "2027-05-05", valor: 2500 });
  assert.equal(est.faturas.c1["2027-05-05"], 2500);
});

test("média diária dos últimos 30 dias", () => {
  const est = { ...estadoVazio(), lancamentos: [
    { tipo: "gasto", data: "2026-12-10", valor: 3000 },
    { tipo: "gasto", data: "2026-12-16", valor: 3000 },
    { tipo: "gasto", data: "2026-10-01", valor: 99999 },
    { tipo: "entrada", data: "2026-12-12", valor: 50000 },
  ] };
  assert.equal(mediaDiaria({ estado: est, hoje }), 200);
});

test("pode gastar: divide até o dia mais apertado (aqui, a véspera do salário)", () => {
  const r = podeGastar({ config, estado: estadoBase(), hoje });
  assert.equal(r.ate.getDate(), 30);
  assert.equal(r.dias, 15);
  assert.equal(r.porDia, Math.floor(35000 / 15));
});

test("pode gastar: olha além do salário quando a fatura come o salário", () => {
  const est = estadoBase();
  est.faturas.c1["2027-01-05"] = 140000;
  const r = podeGastar({ config, estado: est, hoje });
  // em 14/01 (véspera do adiantamento): 5000 + 30000 + 150000 − 20000 − 10000 − 140000 = 15000, em 30 dias
  assert.equal(`${r.ate.getDate()}/${r.ate.getMonth() + 1}`, "14/1");
  assert.equal(r.dias, 30);
  assert.equal(r.porDia, 500);
  assert.ok(r.eventos.some((e) => e.nome === "Fatura Cartão A"));
});

test("pode gastar: entrada com 'já contar' vale desde hoje; sem, só no dia", () => {
  const est = { ...estadoBase(), saldo: { valor: 0, em: "2026-12-16" } };
  assert.equal(podeGastar({ config, estado: est, hoje }).porDia, 0);
  const cfg = { ...config, entradasProgramadas: [{ ...config.entradasProgramadas[0], contarAntes: true }] };
  assert.equal(podeGastar({ config: cfg, estado: est, hoje }).porDia, 2000); // 30000 ÷ 15
});

test("pode gastar: o gasto de hoje não muda o valor por dia, só o que resta", () => {
  const est = estadoBase();
  est.saldo.valor -= 1000; // gastou R$ 10 no débito hoje
  const r = podeGastar({ config, estado: est, hoje, gastoHoje: 1000 });
  assert.equal(r.porDia, Math.floor(35000 / 15));
  assert.equal(r.restaHoje, r.porDia - 1000);
});

test("lista 'A pagar': conta ligada ao salário aparece antes do salário cair, com id para marcar", () => {
  const cfg = { ...config, contasFixas: [...config.contasFixas, { id: "agua", nome: "Água", valor: 4000, dia: 5, pagamentoId: "sal" }] };
  const ev = eventosFuturos({ config: cfg, estado: estadoBase(), hoje, ate: criarData(2027, 1, 28), comPagos: true });
  const agua = ev.find((e) => e.nome === "Água");
  assert.equal(agua.id, "conta:agua:2026-12-31");        // período do salário de 31/12
  assert.equal(`${agua.data.getDate()}/${agua.data.getMonth() + 1}`, "5/1");
  const alu = ev.find((e) => e.id === "conta:alu:2026-12-15");
  assert.equal(alu.pago, true);                          // a já paga vem marcada
  const semPagos = eventosFuturos({ config: cfg, estado: estadoBase(), hoje, ate: criarData(2027, 1, 28) });
  assert.ok(!semPagos.some((e) => e.pago));              // a conta do dinheiro não vê as pagas
});

test("aba Contas: itens agrupados pelo pagamento que paga cada um", () => {
  const ate = criarData(2027, 1, 28);
  const itens = itensAPagar({ config, estado: estadoBase(), hoje, ate });
  const grupos = agruparPorPagamento({ config, hoje, ate, itens });
  const resumo = grupos.map((g) => `${g.pagamento.regra.nome} ${g.pagamento.data.getDate()}/${g.pagamento.data.getMonth() + 1}: ` +
    g.itens.map((i) => `${i.nome}${i.pago ? "✓" : ""}`).join(","));
  assert.deepEqual(resumo, [
    "Adiantamento 15/12: Aluguel✓",
    "Salário 31/12: Guardar,Luz,Fatura Cartão A", // guardar/investir aparece no grupo do salário
    "Adiantamento 15/1: Aluguel",
  ]);
  assert.equal(grupos[0].falta, 0);
  assert.equal(grupos[1].falta, 70000); // luz + fatura + guardar
});

test("conta não marcada de um período que acabou continua aparecendo, como atrasada", () => {
  const cfg = { ...config, contasFixas: [{ id: "seg", nome: "Seguro", valor: 8000, dia: 18, pagamentoId: "adi" }] };
  const est = { ...estadoBase(), usaDesde: "2026-12-16" };
  const depois = criarData(2027, 1, 2); // já no período do salário (31/12)
  const ate = criarData(2027, 2, 14);
  const itens = itensAPagar({ config: cfg, estado: est, hoje: depois, ate });
  const seg = itens.find((i) => i.id === "conta:seg:2026-12-15");
  assert.equal(seg.atrasado, true);
  assert.equal(seg.data.getDate(), 2);                     // pesa hoje
  const grupos = agruparPorPagamento({ config: cfg, hoje: depois, ate, itens });
  assert.equal(grupos[0].atrasadas, true);
  assert.deepEqual(grupos[0].itens.map((i) => i.id), ["conta:seg:2026-12-15"]);
  // e entra na conta do dia
  assert.ok(eventosFuturos({ config: cfg, estado: est, hoje: depois, ate }).some((e) => e.id === "conta:seg:2026-12-15"));
});

test("contas de antes de começar a usar o app nunca ficam atrasadas", () => {
  const cfg = { ...config, contasFixas: [{ id: "seg", nome: "Seguro", valor: 8000, dia: 18, pagamentoId: "adi" }] };
  const est = { ...estadoBase(), usaDesde: "2027-01-02" };
  const itens = itensAPagar({ config: cfg, estado: est, hoje: criarData(2027, 1, 2), ate: criarData(2027, 2, 14) });
  assert.ok(!itens.some((i) => i.id === "conta:seg:2026-12-15"));
});

test("usaDesde de quem já usava: a data mais antiga registrada", async () => {
  const { descobrirUsaDesde } = await import("../js/armazenamento.js");
  const est = { ...estadoVazio(), saldo: { valor: 0, em: "2026-12-16" }, lancamentos: [{ data: "2026-12-14" }], pagos: { x: { em: "2026-12-15" } } };
  assert.equal(descobrirUsaDesde(est, criarData(2026, 12, 20)), "2026-12-14");
  assert.equal(descobrirUsaDesde(estadoVazio(), criarData(2026, 12, 20)), "2026-12-20");
});
