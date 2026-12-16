import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularValor } from "../js/dinheiro.js";

test("continha: soma e subtrai, com vírgula ou ponto", () => {
  assert.equal(calcularValor("12+8,50"), 2050);
  assert.equal(calcularValor("30 - 4,25 + 1"), 2675);
  assert.equal(calcularValor("1.000+0,99"), 100099);
});

test("continha: sem conta é igual a ler o valor", () => {
  assert.equal(calcularValor("45,90"), 4590);
  assert.equal(calcularValor(""), null);
});

test("continha: '+' sobrando no fim não quebra; lixo dá null", () => {
  assert.equal(calcularValor("12+"), 1200);
  assert.equal(calcularValor("12+abc"), null);
});
