// Me devem, conferir extrato e sequência. Valores inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { anotarDivida, receberDivida, emAberto, desfazerRecebimento } from "../js/devem.js";
import { lerExtrato, conferir } from "../js/extrato.js";
import { sequencia, anotarCombinado } from "../js/resumo.js";
import { removerLancamento } from "../js/lancamentos.js";
import { estadoVazio } from "../js/armazenamento.js";

const hoje = new Date(2026, 11, 16);
let n = 0;
const novoId = () => `id${++n}`;

test("me devem: anota, recebe (entra no saldo) e desfaz se apagar a entrada", () => {
  let e = { ...estadoVazio(), saldo: { valor: 1000, em: "2026-12-16" } };
  e = anotarDivida({ estado: e, divida: { id: "d1", pessoa: "Ana", valor: 2500, descricao: "pizza", data: "2026-12-10" } });
  e = anotarDivida({ estado: e, divida: { id: "d2", pessoa: "Ana", valor: 500, descricao: "uber", data: "2026-12-11" } });
  assert.deepEqual(emAberto(e).map((g) => `${g.pessoa} ${g.total}`), ["Ana 3000"]);
  e = receberDivida({ estado: e, id: "d1", hoje, novoId });
  assert.equal(e.saldo.valor, 3500);
  assert.equal(emAberto(e)[0].total, 500);
  const entrada = e.lancamentos.find((l) => l.origem === "deve:d1");
  assert.equal(entrada.descricao, "Ana: pizza");
  const volta = desfazerRecebimento(removerLancamento({ estado: e, id: entrada.id }), "d1");
  assert.equal(volta.saldo.valor, 1000);
  assert.equal(emAberto(volta)[0].total, 3000);
});

test("extrato OFX e CSV (ponto e vírgula, vírgula decimal)", () => {
  const ofx = `<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261212120000[-3:BRT]<TRNAMT>-30.00<MEMO>PADARIA</STMTTRN>
    <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261215<TRNAMT>1500.00<MEMO>VALE</STMTTRN></BANKTRANLIST></OFX>`;
  assert.deepEqual(lerExtrato(ofx, "extrato.ofx"), [
    { data: "2026-12-12", valor: -3000, descricao: "PADARIA" }, { data: "2026-12-15", valor: 150000, descricao: "VALE" }]);
  const csv = "Data;Histórico;Valor\n12/12/2026;Padaria;-30,00\n13/12/2026;Mercado X;-1.234,56\n";
  assert.deepEqual(lerExtrato(csv, "x.csv").map((t) => `${t.data} ${t.valor} ${t.descricao}`),
    ["2026-12-12 -3000 Padaria", "2026-12-13 -123456 Mercado X"]);
});

test("conferir: o que está no banco e não no app (valor igual, data ±2 dias)", () => {
  const estado = { ...estadoVazio(),
    lancamentos: [{ tipo: "gasto", forma: "debito", data: "2026-12-11", valor: 3000 },
                  { tipo: "gasto", forma: "credito", data: "2026-12-12", valor: 9900 }],
    pagos: { "conta:luz:x": { valor: 12000, em: "2026-12-10", descontado: 12000 } },
    recebidos: { "v:2026-12-15": { valor: 150000, em: "2026-12-15" } } };
  const banco = [
    { data: "2026-12-12", valor: -3000, descricao: "Padaria" },    // = débito de 11/12
    { data: "2026-12-12", valor: -3000, descricao: "Padaria 2" },  // segundo igual: falta
    { data: "2026-12-10", valor: -12000, descricao: "Luz" },
    { data: "2026-12-15", valor: 150000, descricao: "Vale" },
    { data: "2026-12-14", valor: -4550, descricao: "Farmácia" },
  ];
  assert.deepEqual(conferir({ estado, transacoes: banco }).map((t) => t.descricao), ["Padaria 2", "Farmácia"]);
});

test("sequência de dias dentro do combinado", () => {
  const config = { cartoes: [] };
  let e = { ...estadoVazio(), lancamentos: [
    { tipo: "gasto", forma: "debito", data: "2026-12-15", valor: 4000 },
    { tipo: "gasto", forma: "debito", data: "2026-12-14", valor: 6000 },
    { tipo: "gasto", forma: "debito", data: "2026-12-12", valor: 9000 }] };
  for (const [k, v] of [["2026-12-12", 5000], ["2026-12-13", 5000], ["2026-12-14", 6000], ["2026-12-15", 5000]]) {
    e = anotarCombinado(e, new Date(`${k}T00:00:00`), v);
  }
  assert.equal(sequencia({ config, estado: e, hoje }), 3); // 15, 14 (no limite) e 13; 12 passou
  // anota só uma vez por dia
  assert.equal(anotarCombinado(e, new Date(2026, 11, 15), 1).combinado["2026-12-15"], 5000);
});
