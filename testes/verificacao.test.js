// Verificação geral de 16/12: cada teste é um problema achado na revisão das contas.
// Valores inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarData, chave, pagamentosEntre, pagamentoAtual } from "../js/datas.js";
import { podeGastar, eventosFuturos, itensAPagar, mediaDiaria } from "../js/projecao.js";
import { marcarPago, desmarcarPago } from "../js/acoes.js";
import { adicionarLancamento, removerLancamento, gastoDoDia } from "../js/lancamentos.js";
import { estadoVazio } from "../js/armazenamento.js";

const base = { seNaoForDiaUtil: "antecipa", inicio: null, fim: null, ajustes: {} };
const sal = { ...base, id: "sal", nome: "Salário", tipo: "dia_fixo", dia: 5, valor: 300000 };
const adi = { ...base, id: "adi", nome: "Adiantamento", tipo: "dia_fixo", dia: 20, valor: 100000 };
const vazio = (extra = {}) => ({ ...estadoVazio(), saldo: { valor: 200000, em: "2026-12-16" }, usaDesde: "2026-12-01", ...extra });
const pode = (config, estado, hoje) => podeGastar({ config, estado, hoje, gastoHoje: gastoDoDia({ config, estado, hoje }) });
const compra = (config, estado, id, data, valor, extra = {}) => adicionarLancamento({ config, estado,
  dados: { id, tipo: "gasto", forma: "credito", cartaoId: "c", data, valor, categoria: "X", ...extra } });

test("compra no crédito com fatura depois do horizonte não aumenta o pode gastar", () => {
  // fecha dia 5, vence 25: a fatura aberta vence 25/01, depois da véspera do 3º pagamento (19/01)
  const config = { pagamentos: [sal, adi], cartoes: [{ id: "c", nome: "C", fechamento: 5, vencimento: 25 }], contasFixas: [], metas: {} };
  const hoje = criarData(2026, 12, 16);
  const antes = pode(config, vazio(), hoje);
  const depois = pode(config, compra(config, vazio(), "1", "2026-12-16", 100000), hoje);
  assert.ok(depois.porDia <= antes.porDia, `${depois.porDia} > ${antes.porDia}`);
  assert.equal(depois.restaHoje, depois.porDia - 100000); // mas conta como gasto de hoje
});

test("pagou a fatura antes de fechar e comprou de novo: a compra nova continua pesando", () => {
  const config = { pagamentos: [sal], cartoes: [{ id: "c", nome: "C", fechamento: 25, vencimento: 5 }], contasFixas: [], metas: {} };
  const hoje = criarData(2026, 12, 16);
  let e = compra(config, vazio(), "1", "2026-12-10", 50000);
  const fatura = itensAPagar({ config, estado: e, hoje, ate: criarData(2027, 1, 31) }).find((i) => i.tipo === "fatura");
  e = marcarPago({ config, estado: e, item: fatura, hoje }).estado;
  const amanha = criarData(2026, 12, 18);
  const r1 = pode(config, e, amanha);
  e = compra(config, e, "2", "2026-12-17", 100000);
  const r2 = pode(config, e, amanha);
  assert.ok(r2.porDia < r1.porDia, "a compra de depois sumiu da conta");
  // e dá para pagar o resto: soma no mesmo registro, e desfazer devolve tudo
  const resto = itensAPagar({ config, estado: e, hoje, ate: criarData(2027, 1, 31) }).find((i) => i.tipo === "fatura" && !i.pago);
  assert.equal(resto.valor, 100000);
  const saldoAntes = e.saldo.valor;
  e = marcarPago({ config, estado: e, item: resto, hoje }).estado;
  assert.equal(e.pagos[resto.id].valor, 150000);
  e = desmarcarPago({ config, estado: e, item: resto, hoje }).estado;
  assert.equal(e.saldo.valor, saldoAntes + 50000);
});

test("conta fixa nova não vira 'atrasada' nos meses de antes do cadastro", () => {
  const config = { pagamentos: [sal], cartoes: [], metas: {},
    contasFixas: [{ id: "net", nome: "Internet", valor: 10000, dia: 10, desde: "2026-12-16" }] };
  const ev = eventosFuturos({ config, estado: vazio({ usaDesde: "2026-08-01" }), hoje: criarData(2026, 12, 16), ate: criarData(2027, 1, 31) })
    .filter((e) => e.tipo === "conta");
  assert.deepEqual(ev.map((e) => chave(e.original)), ["2027-01-10"]);
});

test("conta ligada a pagamento semanal sai uma vez por mês", () => {
  const sem = { ...base, id: "w", nome: "Semanal", tipo: "semanal", aCadaSemanas: 1, inicio: "2026-12-04", valor: 50000 };
  const config = { pagamentos: [sem], cartoes: [], metas: {}, contasFixas: [{ id: "a", nome: "Aluguel", valor: 100000, dia: 10, pagamentoId: "w" }] };
  const ev = eventosFuturos({ config, estado: vazio({ usaDesde: "2026-12-16" }), hoje: criarData(2026, 12, 16), ate: criarData(2027, 2, 28) })
    .filter((e) => e.tipo === "conta");
  assert.deepEqual(ev.map((e) => chave(e.original)), ["2027-01-10", "2027-02-10"]);
});

test("cartão 'pago com o Salário': a fatura pesa no dia do Salário, não no vencimento", () => {
  const config = { pagamentos: [sal, adi], contasFixas: [], metas: {},
    cartoes: [{ id: "c", nome: "C", fechamento: 15, vencimento: 25, pagamentoId: "sal" }] };
  const e = vazio({ faturas: { c: { "2027-01-25": 40000 } } });
  const f = eventosFuturos({ config, estado: e, hoje: criarData(2026, 12, 16), ate: criarData(2027, 1, 31) }).find((x) => x.tipo === "fatura");
  assert.equal(chave(f.data), "2027-01-05");
  assert.equal(chave(f.original), "2027-01-25");
  assert.equal(f.atrasado, false);
});

test("conta ligada que vence depois do pagamento seguinte não aparece como atrasada", () => {
  const config = { pagamentos: [sal, adi], cartoes: [], metas: {},
    contasFixas: [{ id: "a", nome: "Aluguel", valor: 100000, dia: 25, pagamentoId: "sal" }] };
  const it = itensAPagar({ config, estado: vazio(), hoje: criarData(2026, 12, 10), ate: criarData(2027, 1, 31) });
  const dez = it.find((i) => chave(i.original) === "2026-12-25");
  assert.ok(dez && !dez.atrasado);
});

test("pagamento de janeiro antecipado para dezembro aparece na virada do ano", () => {
  // 01/01/2028 é sábado; feriado de qualquer jeito: antecipa para sexta 31/12/2027
  const r = { ...base, id: "r", nome: "R", tipo: "dia_fixo", dia: 1, valor: 1 };
  assert.deepEqual(pagamentosEntre([r], criarData(2027, 12, 1), criarData(2027, 12, 31)).map((p) => chave(p.data)), ["2027-12-01", "2027-12-31"]);
  assert.equal(chave(pagamentoAtual([r], criarData(2027, 12, 31)).data), "2027-12-31");
});

test("apagar o lançamento de uma entrada programada recebida volta a ficar 'a receber'", () => {
  const e = adicionarLancamento({ config: { cartoes: [] }, estado: vazio({ recebidos: { "prog:x": { valor: 5000, em: "2026-12-16" } } }),
    dados: { id: "l", tipo: "entrada", data: "2026-12-16", valor: 5000, origem: "prog:x" } });
  const depois = removerLancamento({ estado: e, id: "l" });
  assert.equal(depois.recebidos["prog:x"], undefined);
  assert.equal(depois.saldo.valor, 200000);
});

test("média por dia: com menos de 7 dias não sugere; depois divide pelos dias de uso", () => {
  const gastos = (n) => Array.from({ length: n }, (_, i) => ({ tipo: "gasto", data: `2026-12-${String(16 - i).padStart(2, "0")}`, valor: 10000 }));
  assert.equal(mediaDiaria({ estado: vazio({ usaDesde: "2026-12-12", lancamentos: gastos(5) }), hoje: criarData(2026, 12, 16) }), 0);
  assert.equal(mediaDiaria({ estado: vazio({ usaDesde: "2026-12-07", lancamentos: gastos(10) }), hoje: criarData(2026, 12, 16) }), 10000);
});

test("limite seguro do Futuro: gastando ele, o menor saldo fica em zero (e 1 centavo a mais fica negativo)", async () => {
  const { limiteSeguro, projetar } = await import("../js/projecao.js");
  const config = { pagamentos: [sal, adi], cartoes: [], metas: {}, contasFixas: [{ id: "a", nome: "Aluguel", valor: 150000, dia: 10 }] };
  const estado = vazio({ usaDesde: "2026-12-16" });
  const hoje = criarData(2026, 12, 16), ate = criarData(2027, 12, 31);
  const x = limiteSeguro({ config, estado, hoje, ate });
  assert.ok(x > 0);
  assert.ok(projetar({ config, estado, hoje, ate, gastoDiario: x }).menor >= 0);
  assert.ok(projetar({ config, estado, hoje, ate, gastoDiario: x + 1 }).menor < 0);
});

test("ajustar saldo com o salário dentro: não conta o salário duas vezes", async () => {
  const { ajustarComRecebidos, receber } = await import("../js/acoes.js");
  const config = { pagamentos: [sal, adi], cartoes: [], metas: {}, contasFixas: [] };
  const hoje = criarData(2027, 1, 5); // dia do Salário (05/01, terça)
  const est = vazio({ saldo: { valor: 50000, em: "2027-01-04" }, recebidos: { "adi:2026-12-18": { valor: 1, em: "2026-12-18" } } });
  const atual = pagamentoAtual(config.pagamentos, hoje);
  // banco mostra 3.500 (500 de antes + 3.000 do salário)
  const certo = pode(config, receber({ estado: est, pagamento: atual, valor: 300000, hoje }), hoje);
  const ajustado = ajustarComRecebidos({ estado: est, valor: 350000, hoje, pagamentos: [atual], novoId: () => "x" });
  assert.equal(pode(config, ajustado, hoje).porDia, certo.porDia);
  assert.equal(ajustado.saldo.valor, 350000);
});

test("salário que caiu antes do dia: marcado no ajuste, não entra de novo no dia", async () => {
  const { ajustarComRecebidos } = await import("../js/acoes.js");
  const config = { pagamentos: [sal, adi], cartoes: [], metas: {}, contasFixas: [] };
  const hoje = criarData(2027, 1, 4); // salário previsto para 05/01, caiu dia 04
  const est = vazio({ saldo: { valor: 50000, em: "2027-01-04" }, recebidos: { "adi:2026-12-18": { valor: 1, em: "2026-12-18" } } });
  const proximo = pagamentosEntre(config.pagamentos, criarData(2027, 1, 5), criarData(2027, 1, 5))[0];
  const ajustado = ajustarComRecebidos({ estado: est, valor: 350000, hoje, pagamentos: [proximo], novoId: () => "x" });
  const entradas = eventosFuturos({ config, estado: ajustado, hoje, ate: criarData(2027, 1, 31) }).filter((e) => e.tipo === "entrada");
  assert.deepEqual(entradas.map((e) => [chave(e.data), e.nome]), [["2027-01-20", "Adiantamento"]]);
  // e no dia 05 o "caiu?" não aparece: já está recebido
  assert.ok(ajustado.recebidos[`sal:2027-01-05`]);
});

test("ajustar com entrada programada dentro: vira lançamento e o saldo fica o digitado", async () => {
  const { ajustarComRecebidos } = await import("../js/acoes.js");
  const a = ajustarComRecebidos({ estado: vazio(), valor: 260000, hoje: criarData(2026, 12, 18),
    programadas: [{ id: "p13", nome: "13º", valor: 60000 }], novoId: () => "l1" });
  assert.equal(a.saldo.valor, 260000);
  assert.equal(a.recebidos["prog:p13"].valor, 60000);
  assert.equal(a.lancamentos[0].origem, "prog:p13");
});

test("conta antiga (sem data de cadastro): vencimentos de antes de usar o app não ficam atrasados", () => {
  const config = { pagamentos: [sal, adi], cartoes: [], metas: {}, contasFixas: [{ id: "a", nome: "Aluguel", valor: 100000, dia: 10 }] };
  // começou a usar no dia 12 (depois do vencimento do dia 10, no mesmo período do Salário de 05/12)
  const ev = eventosFuturos({ config, estado: vazio({ usaDesde: "2026-12-12" }), hoje: criarData(2026, 12, 16), ate: criarData(2027, 1, 31) })
    .filter((e) => e.tipo === "conta");
  assert.deepEqual(ev.map((e) => chave(e.original)), ["2027-01-10"]);
});

test("configuração inicial: conta vale desde o começo do período (para o 'já pagou estas?')", async () => {
  const { SECOES } = await import("../js/secoes.js");
  const { pagamentoAtual: atual, hoje: h, chave: k } = await import("../js/datas.js");
  const secao = SECOES.find((s) => s.id === "contasFixas");
  const linha = { querySelector: (sel) => ({ nome: { value: "Luz" }, valor: { value: "150" }, dia: { value: "14" }, pagamentoId: { value: "" } })[sel.match(/name="(\w+)"/)[1]] };
  const raiz = { querySelectorAll: () => [Object.assign(linha, { dataset: { id: "x" } })] };
  const r = { config: { pagamentos: [sal, adi] }, estado: vazio(), primeiraVez: true };
  assert.equal(secao.ler(raiz, r), null);
  const esperado = k(atual([sal, adi], h())?.data ?? h());
  assert.equal(r.config.contasFixas[0].desde, esperado);
});

test("editar lançamento: débito → crédito em 2x ajusta saldo e faturas", async () => {
  const { editarLancamento } = await import("../js/lancamentos.js");
  const config = { pagamentos: [sal], cartoes: [{ id: "c", nome: "C", fechamento: 25, vencimento: 5 }], contasFixas: [], metas: {} };
  let e = adicionarLancamento({ config, estado: vazio(), dados: { id: "g", tipo: "gasto", forma: "debito", data: "2026-12-16", valor: 5000, categoria: "X", criadoEm: "t" } });
  assert.equal(e.saldo.valor, 195000);
  e = editarLancamento({ config, estado: e, id: "g", dados: { tipo: "gasto", forma: "credito", cartaoId: "c", nParcelas: 2, data: "2026-12-16", valor: 8000, categoria: "Y" } });
  assert.equal(e.saldo.valor, 200000);                       // débito desfeito
  assert.deepEqual(e.faturas.c, { "2027-01-05": 4000, "2027-02-05": 4000 });
  assert.equal(e.lancamentos.length, 1);
  assert.equal(e.lancamentos[0].criadoEm, "t");
});

test("editar a entrada de uma programada recebida: continua recebida, com o valor novo", async () => {
  const { editarLancamento } = await import("../js/lancamentos.js");
  let e = adicionarLancamento({ config: { cartoes: [] }, estado: vazio({ recebidos: { "prog:x": { valor: 5000, em: "2026-12-16" } } }),
    dados: { id: "l", tipo: "entrada", data: "2026-12-16", valor: 5000, origem: "prog:x" } });
  e = editarLancamento({ config: { cartoes: [] }, estado: e, id: "l", dados: { tipo: "entrada", data: "2026-12-16", valor: 7000 } });
  assert.equal(e.recebidos["prog:x"].valor, 7000);
  assert.equal(e.saldo.valor, 207000);
  assert.equal(e.lancamentos[0].origem, "prog:x");
});

test("comparar com o mês anterior: no mês corrente, só até o mesmo dia", async () => {
  const { compararComMesAnterior } = await import("../js/resumo.js");
  const g = (data, valor) => ({ tipo: "gasto", categoria: "Comida", data, valor });
  const estado = vazio({ lancamentos: [g("2026-11-10", 1000), g("2026-11-20", 9999), g("2026-12-05", 1300)] });
  const c = compararComMesAnterior({ estado, anoMes: "2026-12", hoje: criarData(2026, 12, 16) });
  assert.equal(c.anterior.get("Comida"), 1000); // 20/11 fica de fora (depois do dia 16)
  assert.equal(c.atual.get("Comida"), 1300);
  const jan = compararComMesAnterior({ estado, anoMes: "2026-11", hoje: criarData(2026, 12, 16) });
  assert.equal(jan.mesAnterior, "2026-10");
  assert.equal(jan.atual.get("Comida"), 10999); // mês que já acabou: inteiro
});
