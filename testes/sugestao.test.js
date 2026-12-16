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
