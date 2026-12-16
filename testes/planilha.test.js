import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarCsv } from "../js/planilha.js";

test("CSV no jeito brasileiro: ; separa, vírgula nos centavos, gasto negativo, mais antigo primeiro", () => {
  const config = { cartoes: [{ id: "c1", nome: "Cartão X" }] };
  const estado = { lancamentos: [
    { tipo: "gasto", data: "2026-12-10", valor: 30000, categoria: "Compras", forma: "credito", cartaoId: "c1", descricao: "tênis", parcelas: [{}, {}, {}] },
    { tipo: "entrada", data: "2026-12-01", valor: 150050, descricao: "salário" },
    { tipo: "gasto", data: "2026-12-12", valor: 1850, categoria: "Comida fora", forma: "debito", descricao: 'café; "o bom"' },
  ] };
  const csv = gerarCsv({ config, estado });
  assert.ok(csv.startsWith("﻿"));
  const linhas = csv.slice(1).split("\r\n");
  assert.equal(linhas[0], "Data;Tipo;Categoria;Descrição;Forma;Cartão;Parcelas;Valor");
  assert.equal(linhas[1], "01/12/2026;Entrada;;salário;;;;1500,50");
  assert.equal(linhas[2], "10/12/2026;Gasto;Compras;tênis;Crédito;Cartão X;3;-300,00");
  assert.equal(linhas[3], '12/12/2026;Gasto;Comida fora;"café; ""o bom""";Débito/Pix;;;-18,50');
});
