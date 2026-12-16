// Categoria automática, autocompletar e avisos de limite. Valores inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sugerirCategoria, descricoesFrequentes, avisosDeLimite } from "../js/sugestao.js";

const g = (data, descricao, categoria, valor = 1000) => ({ tipo: "gasto", data, descricao, categoria, valor });
const lancamentos = [
  g("2026-11-02", "Uber", "Transporte"),
  g("2026-12-01", "uber", "Lazer"),          // a mais recente manda
  g("2026-12-03", "Padaria Sol", "Mercado"),
  g("2026-12-05", "Padaria Sol", "Mercado"),
  g("2026-12-06", "Farmácia", "Saúde"),
  { tipo: "entrada", data: "2026-12-07", descricao: "Uber reembolso", valor: 500 },
];

test("categoria: igual (sem acento/maiúscula) pela mais recente; senão pelo começo", () => {
  assert.equal(sugerirCategoria(lancamentos, "UBER"), "Lazer");
  assert.equal(sugerirCategoria(lancamentos, "farmacia"), "Saúde");
  assert.equal(sugerirCategoria(lancamentos, "pada"), "Mercado");
  assert.equal(sugerirCategoria(lancamentos, "pa"), null);       // curto demais
  assert.equal(sugerirCategoria(lancamentos, "cinema"), null);   // nunca lançou
});

test("descrições mais usadas primeiro, sem repetir", () => {
  assert.deepEqual(descricoesFrequentes(lancamentos).slice(0, 2), ["Padaria Sol", "uber"]);
  assert.equal(descricoesFrequentes(lancamentos).length, 3);
});

test("avisos de limite: 80% ou mais, do mais estourado para o menos", () => {
  const config = { limites: { Mercado: 2400, "Saúde": 1000, Lazer: 5000 } };
  const avisos = avisosDeLimite({ config, estado: { lancamentos }, anoMes: "2026-12" });
  assert.deepEqual(avisos.map((a) => `${a.categoria} ${Math.round(a.uso * 100)} ${a.passou}`),
    ["Saúde 100 false", "Mercado 83 false"]);
});

test("já comprometido: faturas depois da de agora, por mês, sem as pagas", async () => {
  const { comprometido } = await import("../js/resumo.js");
  const config = { cartoes: [{ id: "c1", fechamento: 28, vencimento: 5 }, { id: "c2", fechamento: 10, vencimento: 20 }] };
  const estado = { faturas: { c1: { "2027-01-05": 1000, "2027-02-05": 2000, "2027-03-05": 500 }, c2: { "2027-01-20": 700, "2027-02-20": 300 } },
    pagos: { "fatura:c1:2027-03-05": { valor: 500 } } };
  // hoje 16/12: fatura de agora do c1 = jan/05; do c2 = jan/20 (fechou dia 10)
  const r = comprometido({ config, estado, hoje: new Date(2026, 11, 16) });
  assert.deepEqual(r, [{ anoMes: "2027-02", valor: 2300 }]);
});
