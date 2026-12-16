// Assinaturas, lembretes no calendário e objetivos. Valores inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarData } from "../js/datas.js";
import { lancarAssinaturas, assinaturasPrevistas } from "../js/assinaturas.js";
import { gerarIcs } from "../js/calendario.js";
import { eventosFuturos, itensAPagar, mediaDiaria, podeGastar } from "../js/projecao.js";
import { marcarPago, desmarcarPago } from "../js/acoes.js";
import { removerLancamento } from "../js/lancamentos.js";
import { resumoDoMes } from "../js/resumo.js";
import { estadoVazio } from "../js/armazenamento.js";

const base = { seNaoForDiaUtil: "mantem", inicio: null, fim: null, ajustes: {} };
const cartao = { id: "c1", nome: "Cartão A", fechamento: 29, vencimento: 5 };
const config = {
  pagamentos: [{ ...base, id: "sal", nome: "Salário", tipo: "dia_fixo", dia: 1, valor: 300000 }],
  contasFixas: [{ id: "luz", nome: "Luz", valor: 9000, dia: 10 }], cartoes: [cartao],
  assinaturas: [{ id: "s1", nome: "Streaming", valor: 3990, cartaoId: "c1", dia: 12, categoria: "Lazer", desde: "2026-11-20" }],
};
const hoje = criarData(2026, 12, 16);
const est0 = () => ({ ...estadoVazio(), saldo: { valor: 50000, em: "2026-12-16" }, usaDesde: "2026-11-20",
  recebidos: { "sal:2026-12-01": { valor: 300000, em: "2026-12-01" } } });

test("assinatura: vira gasto no cartão no dia da cobrança, uma vez só", () => {
  const e = lancarAssinaturas({ config, estado: est0(), hoje });
  const l = e.lancamentos.filter((x) => x.assinatura === "s1");
  assert.deepEqual(l.map((x) => x.data), ["2026-12-12"]); // nov/12 é antes do cadastro
  assert.equal(l[0].forma, "credito");
  assert.equal(e.faturas.c1["2027-01-05"], 3990);
  // de novo no mesmo dia: não duplica
  assert.equal(lancarAssinaturas({ config, estado: e, hoje }).lancamentos.length, 1);
  // apagou o lançamento: não volta
  const sem = removerLancamento({ estado: e, id: l[0].id });
  assert.equal(lancarAssinaturas({ config, estado: sem, hoje }).lancamentos.length, 0);
});

test("assinatura: as próximas cobranças entram nas faturas futuras, não na média", () => {
  const prev = assinaturasPrevistas({ config, hoje, ate: criarData(2027, 2, 28) });
  assert.deepEqual(prev.map((p) => p.venc), ["2027-02-05", "2027-03-05"]); // jan/12 e fev/12
  const e = lancarAssinaturas({ config, estado: est0(), hoje });
  const ev = eventosFuturos({ config, estado: e, hoje, ate: criarData(2027, 2, 28) });
  const fat = ev.filter((x) => x.tipo === "fatura").map((x) => `${x.venc} ${-x.valor}`);
  assert.deepEqual(fat, ["2027-01-05 3990", "2027-02-05 3990"]);
  assert.equal(mediaDiaria({ estado: e, hoje }), 0);
});

test("calendário: um evento por conta e por cartão, todo mês, sem valores", () => {
  const ics = gerarIcs({ config: { ...config, contasFixas: [...config.contasFixas, { id: "a", nome: "Aluguel", valor: 1, dia: 31 }] }, hoje });
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 3);
  assert.match(ics, /SUMMARY:Vence: Luz/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270110/); // dia 10 já passou em dezembro
  assert.match(ics, /BYMONTHDAY=28,29,30,31;BYSETPOS=-1/); // dia 31 = último dia do mês
  const trinta = gerarIcs({ config: { contasFixas: [{ id: "f", nome: "Facul", dia: 30 }] }, hoje });
  assert.match(trinta, /BYMONTHDAY=28,29,30;BYSETPOS=-1/);   // 30 (não 31); fev = último dia
  assert.match(trinta, /DTSTART;VALUE=DATE:20261230/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261231/);
  assert.match(ics, /TRIGGER:-PT15H/);
  assert.doesNotMatch(ics, /R\$|90,00/);
  assert.ok(ics.includes("\r\n"));
});

const comObjetivo = { ...config, assinaturas: [],
  objetivos: [{ id: "v1", nome: "Viagem", alvo: 100000, prazo: "2027-03", pagamentoId: "sal" }] };

test("objetivo: o que falta dividido pelos pagamentos até o prazo", () => {
  const e = { ...est0(), objetivos: { v1: 10000 } };
  const itens = itensAPagar({ config: comObjetivo, estado: e, hoje, ate: criarData(2027, 6, 30) })
    .filter((i) => i.tipo === "objetivo");
  // dez/01, jan/01, fev/01, mar/01 = 4 pagamentos para 90.000 → 22.500 cada
  assert.deepEqual(itens.map((i) => `${i.id} ${i.valor}`), [
    "obj:v1:2026-12-01 22500", "obj:v1:2027-01-01 22500", "obj:v1:2027-02-01 22500", "obj:v1:2027-03-01 22500"]);
});

test("objetivo: marcar soma no guardado e no resumo; desmarcar desfaz", () => {
  const item = itensAPagar({ config: comObjetivo, estado: est0(), hoje, ate: criarData(2027, 1, 31) })
    .find((i) => i.tipo === "objetivo");
  const { estado } = marcarPago({ config: comObjetivo, estado: est0(), item, hoje });
  assert.equal(estado.objetivos.v1, 25000);
  assert.equal(estado.saldo.valor, 25000);
  assert.equal(resumoDoMes({ estado, anoMes: "2026-12" }).guardado, 25000);
  // os próximos dividem só o que falta
  const prox = itensAPagar({ config: comObjetivo, estado, hoje, ate: criarData(2027, 6, 30) })
    .filter((i) => i.tipo === "objetivo" && !i.pago).map((i) => i.valor);
  assert.deepEqual(prox, [25000, 25000, 25000]);
  const volta = desmarcarPago({ config: comObjetivo, estado, item, hoje }).estado;
  assert.equal(volta.objetivos.v1, 0);
  assert.equal(volta.saldo.valor, 50000);
});

test("pode gastar: com a entrada 'já contar', hoje não passa do que tem na conta", () => {
  const cfg = { pagamentos: config.pagamentos, contasFixas: [], cartoes: [],
    entradasProgramadas: [{ id: "x", nome: "Extra", valor: 100000, data: "2026-12-18", contarAntes: true }] };
  const e = { ...est0(), saldo: { valor: 500, em: "2026-12-16" } };
  const r = podeGastar({ config: cfg, estado: e, hoje });
  assert.ok(r.porDia > 500);            // a média conta com o extra
  assert.equal(r.limitadoHoje, true);
  assert.equal(r.restaHoje, 500);       // hoje: só o que tem na conta
  assert.equal(r.esperando.chega.getDate(), 18);
  // gastou 200 hoje: resta 300
  assert.equal(podeGastar({ config: cfg, estado: { ...e, saldo: { valor: 300, em: "2026-12-16" } }, hoje, gastoHoje: 200 }).restaHoje, 300);
  // sem "já contar": nada muda
  const sem = podeGastar({ config: { ...cfg, entradasProgramadas: [{ ...cfg.entradasProgramadas[0], contarAntes: false }] }, estado: e, hoje });
  assert.equal(sem.limitadoHoje, false);
});

test("pode gastar: pagamento sem confirmar não vale hoje", () => {
  const cfg = { pagamentos: config.pagamentos, contasFixas: [], cartoes: [] };
  const e = { ...est0(), saldo: { valor: 500, em: "2026-12-16" }, recebidos: {} }; // salário de 01/12 sem "caiu?"
  const r = podeGastar({ config: cfg, estado: e, hoje });
  assert.equal(r.limitadoHoje, true);
  assert.equal(r.restaHoje, 500);
  assert.equal(r.esperando.chega, null);
});
