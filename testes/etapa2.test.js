// Testes da Etapa 2: dinheiro digitado, compromissos do período e ações. Rode com:  node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarData, chave, pagamentoAtual, proximoPagamento } from "../js/datas.js";
import { paraCentavos, paraCampo } from "../js/dinheiro.js";
import { listarCompromissos, totalPendente, proximoDiaDoMes } from "../js/compromissos.js";
import { marcarPago, desmarcarPago, receber, chaveRecebimento } from "../js/acoes.js";

test("dinheiro: o que a pessoa digita vira centavos", () => {
  assert.equal(paraCentavos("1.234,56"), 123456);
  assert.equal(paraCentavos("1234.56"), 123456);
  assert.equal(paraCentavos("1.234"), 123400); // mil duzentos e trinta e quatro
  assert.equal(paraCentavos("R$ 50"), 5000);
  assert.equal(paraCentavos("-20,5"), -2050);
  assert.equal(paraCentavos(""), null);
  assert.equal(paraCentavos("abc"), null);
  assert.equal(paraCampo(4156), "41,56");
});

test("proximoDiaDoMes: dia 31 em fevereiro e virada do mês", () => {
  assert.equal(chave(proximoDiaDoMes(31, criarData(2027, 2, 10))), "2027-02-28");
  assert.equal(chave(proximoDiaDoMes(5, criarData(2026, 12, 20))), "2027-01-05");
});

// Cenário parecido com o da Ary, com valores inventados.
const base = { seNaoForDiaUtil: "antecipa", inicio: null, fim: null, ajustes: {} };
const config = {
  pagamentos: [
    { ...base, id: "adi", nome: "Adiantamento", tipo: "dia_fixo", dia: 15, valor: 100000 },
    { ...base, id: "sal", nome: "Salário", tipo: "ultimo_dia", valor: 150000 },
  ],
  contasFixas: [
    { id: "alug", nome: "Aluguel", valor: 40000, dia: 21, pagamentoId: "adi" },
    { id: "agua", nome: "Água", valor: 5000, dia: 5, pagamentoId: "adi" }, // vence dia 5, mas paga com o dia 15
    { id: "net", nome: "Internet", valor: 10000, dia: 18, pagamentoId: null },
  ],
  cartoes: [{ id: "c1", nome: "Roxo", fechamento: 3, vencimento: 10 }],
  metas: { guardar: 50000, investir: 25000, pagamentoId: "sal", reservaAlvo: 500000, reservaPrimeiro: true },
};
const estadoBase = {
  saldo: { valor: 200000, em: null }, pagos: {}, recebidos: {}, reserva: 0, investido: 0,
  lancamentos: [], faturas: { c1: { "2027-01-10": 30000 } },
};

function montar(dataHoje, estado = estadoBase) {
  const atual = pagamentoAtual(config.pagamentos, dataHoje);
  const proximo = proximoPagamento(config.pagamentos, dataHoje);
  return listarCompromissos({ config, estado, hoje: dataHoje, atual, proximo });
}

test("período do adiantamento: contas ligadas a ele + internet pela data + fatura", () => {
  const lista = montar(criarData(2026, 12, 16));
  const nomes = lista.map((c) => c.nome).sort();
  assert.deepEqual(nomes, ["Aluguel", "Fatura Roxo", "Internet", "Água"].sort());
  assert.equal(totalPendente(lista), 40000 + 5000 + 10000 + 30000);
});

test("período do salário: nada das contas do adiantamento, entra a reserva", () => {
  const lista = montar(criarData(2027, 1, 2));
  const nomes = lista.map((c) => c.nome).sort();
  assert.deepEqual(nomes, ["Fatura Roxo", "Guardar na reserva"].sort());
  // reserva primeiro: guardar + investir vão juntos para a reserva
  assert.equal(lista.find((c) => c.tipo === "reserva").valor, 75000);
});

test("reserva completa: o valor passa a ser investido", () => {
  const lista = montar(criarData(2027, 1, 2), { ...estadoBase, reserva: 500000 });
  const meta = lista.find((c) => c.tipo === "investir");
  assert.equal(meta.nome, "Investir");
  assert.equal(meta.valor, 75000);
});

test("marcar como pago: sai do saldo e da lista → o livre não muda", () => {
  const dataHoje = criarData(2026, 12, 16);
  const lista = montar(dataHoje);
  const livreAntes = estadoBase.saldo.valor - totalPendente(lista);

  const aluguel = lista.find((c) => c.nome === "Aluguel");
  const depois = marcarPago({ config, estado: estadoBase, item: aluguel, hoje: dataHoje });
  const listaDepois = montar(dataHoje, depois.estado);
  const livreDepois = depois.estado.saldo.valor - totalPendente(listaDepois);

  assert.equal(depois.estado.saldo.valor, 200000 - 40000);
  assert.equal(livreDepois, livreAntes);
  assert.equal(estadoBase.saldo.valor, 200000, "o estado original não pode mudar");
});

test("fatura paga zera o cartão; desmarcar devolve tudo", () => {
  const dataHoje = criarData(2026, 12, 16);
  const fatura = montar(dataHoje).find((c) => c.tipo === "fatura");
  const pago = marcarPago({ config, estado: estadoBase, item: fatura, hoje: dataHoje });
  assert.equal(pago.estado.faturas.c1["2027-01-10"], 0);
  assert.equal(pago.estado.saldo.valor, 170000);

  const desfeito = desmarcarPago({ ...pago, item: fatura, hoje: dataHoje });
  assert.equal(desfeito.estado.faturas.c1["2027-01-10"], 30000);
  assert.equal(desfeito.estado.saldo.valor, 200000);
  assert.deepEqual(desfeito.estado.pagos, {});
});

test("receber pagamento soma no saldo e fica lembrado", () => {
  const dataHoje = criarData(2026, 12, 31);
  const atual = pagamentoAtual(config.pagamentos, dataHoje);
  const est = receber({ estado: estadoBase, pagamento: atual, valor: 160000, hoje: dataHoje });
  assert.equal(est.saldo.valor, 360000);
  assert.ok(est.recebidos[chaveRecebimento(atual)]);
});
