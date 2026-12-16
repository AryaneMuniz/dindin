// Testes da Etapa 3: em qual fatura cai a compra, parcelas e lançamentos. Rode com:  node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarData, chave, pagamentoAtual, proximoPagamento } from "../js/datas.js";
import { vencimentoDaCompra, faturaAtual, dividirParcelas, parcelasDaCompra } from "../js/cartoes.js";
import { adicionarLancamento, removerLancamento, gastoDoDia, parcelasFuturas } from "../js/lancamentos.js";
import { listarCompromissos, totalPendente } from "../js/compromissos.js";
import { calcularDia } from "../js/calculo.js";
import { estadoVazio, migrar } from "../js/armazenamento.js";

const roxo = { id: "c1", nome: "Roxo", fechamento: 3, vencimento: 10 };

test("compra antes do fechamento cai na fatura deste mês; no dia ou depois, na seguinte", () => {
  assert.equal(chave(vencimentoDaCompra(roxo, criarData(2026, 12, 2))), "2026-12-10");
  assert.equal(chave(vencimentoDaCompra(roxo, criarData(2026, 12, 3))), "2027-01-10"); // dia do fechamento
  assert.equal(chave(vencimentoDaCompra(roxo, criarData(2026, 12, 16))), "2027-01-10");
});

test("cartão que vence antes do dia de fechamento (fecha 25, vence 5)", () => {
  const c = { id: "x", fechamento: 25, vencimento: 5 };
  assert.equal(chave(vencimentoDaCompra(c, criarData(2026, 12, 20))), "2027-01-05");
  assert.equal(chave(vencimentoDaCompra(c, criarData(2026, 12, 26))), "2027-02-05");
});

test("parcelas: sobra de centavo na 1ª e uma fatura por mês", () => {
  assert.deepEqual(dividirParcelas(10000, 3), [3334, 3333, 3333]);
  assert.deepEqual(parcelasDaCompra(roxo, criarData(2026, 12, 16), 30000, 3), [
    { fatura: "2027-01-10", valor: 10000 },
    { fatura: "2027-02-10", valor: 10000 },
    { fatura: "2027-03-10", valor: 10000 },
  ]);
});

const base = { seNaoForDiaUtil: "antecipa", inicio: null, fim: null, ajustes: {} };
const config = {
  pagamentos: [
    { ...base, id: "adi", nome: "Adiantamento", tipo: "dia_fixo", dia: 15, valor: 100000 },
    { ...base, id: "sal", nome: "Salário", tipo: "ultimo_dia", valor: 150000 },
  ],
  contasFixas: [], cartoes: [roxo], metas: {},
};
const dia16 = criarData(2026, 12, 16);
const comSaldo = () => ({ ...estadoVazio(), saldo: { valor: 100000, em: "2026-12-16" } });

/** O número que a pessoa vê, calculado do jeito que a tela calcula. */
function podeGastar(estado, hoje = dia16) {
  const atual = pagamentoAtual(config.pagamentos, hoje);
  const proximo = proximoPagamento(config.pagamentos, hoje);
  const lista = listarCompromissos({ config, estado, hoje, atual, proximo });
  return calcularDia({
    hoje, dataProximoPagamento: proximo.data, saldo: estado.saldo.valor,
    gastoHoje: gastoDoDia({ config, estado, hoje }), compromissos: totalPendente(lista),
  });
}

const gasto = (extra) => ({ id: "g1", tipo: "gasto", data: "2026-12-16", valor: 3000, categoria: "Mercado", descricao: "", forma: "debito", ...extra });

test("débito: sai do saldo, e o 'pode gastar hoje' cai exatamente o valor", () => {
  const antes = podeGastar(comSaldo());
  const est = adicionarLancamento({ config, estado: comSaldo(), dados: gasto() });
  assert.equal(est.saldo.valor, 97000);
  const depois = podeGastar(est);
  assert.equal(depois.porDia, antes.porDia);
  assert.equal(depois.restaHoje, antes.restaHoje - 3000);
});

test("crédito à vista: saldo igual, vai para a fatura, e pesa no dia igual ao débito", () => {
  const antes = podeGastar(comSaldo());
  const est = adicionarLancamento({ config, estado: comSaldo(), dados: gasto({ forma: "credito", cartaoId: "c1" }) });
  assert.equal(est.saldo.valor, 100000);
  assert.equal(est.faturas.c1["2027-01-10"], 3000);
  const depois = podeGastar(est);
  assert.equal(depois.porDia, antes.porDia);
  assert.equal(depois.restaHoje, antes.restaHoje - 3000);
});

test("crédito 3x: só a 1ª parcela pesa agora; as outras são parcelas futuras", () => {
  const antes = podeGastar(comSaldo());
  const est = adicionarLancamento({ config, estado: comSaldo(), dados: gasto({ valor: 30000, forma: "credito", cartaoId: "c1", nParcelas: 3 }) });
  assert.equal(gastoDoDia({ config, estado: est, hoje: dia16 }), 10000);
  assert.equal(parcelasFuturas({ config, estado: est, hoje: dia16 }), 20000);
  assert.equal(podeGastar(est).restaHoje, antes.restaHoje - 10000);
});

test("amanhã a compra no crédito continua separada (agora como fatura)", () => {
  const amanha = criarData(2026, 12, 17);
  const semCompra = podeGastar(comSaldo(), amanha);
  const est = adicionarLancamento({ config, estado: comSaldo(), dados: gasto({ forma: "credito", cartaoId: "c1" }) });
  assert.equal(podeGastar(est, amanha).livre, semCompra.livre - 3000);
});

test("entrada soma no saldo; apagar desfaz tudo", () => {
  let est = adicionarLancamento({ config, estado: comSaldo(), dados: { id: "e1", tipo: "entrada", data: "2026-12-16", valor: 5000 } });
  assert.equal(est.saldo.valor, 105000);
  est = adicionarLancamento({ config, estado: est, dados: gasto({ id: "g2", valor: 30000, forma: "credito", cartaoId: "c1", nParcelas: 3 }) });
  est = removerLancamento({ estado: est, id: "g2" });
  est = removerLancamento({ estado: est, id: "e1" });
  assert.equal(est.saldo.valor, 100000);
  assert.ok(Object.values(est.faturas.c1).every((v) => v === 0));
  assert.equal(est.lancamentos.length, 0);
});

test("migração: o 'fatura' antigo do cartão vira a fatura atual no estado", () => {
  const cfg = { cartoes: [{ ...roxo, fatura: 45000 }] };
  const est = estadoVazio();
  assert.equal(migrar(cfg, est, dia16), true);
  assert.equal(est.faturas.c1[faturaAtual(roxo, dia16)], 45000);
  assert.equal("fatura" in cfg.cartoes[0], false);
  assert.equal(migrar(cfg, est, dia16), false, "só migra uma vez");
});
