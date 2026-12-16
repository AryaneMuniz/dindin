import { test } from "node:test";
import assert from "node:assert/strict";
import { rostoDaCategoria, historicoCategoria, mesesAntes } from "../js/categorias.js";

test("cada categoria tem sempre o mesmo ícone e a mesma cor (acento não importa)", () => {
  assert.deepEqual(rostoDaCategoria("Saúde"), rostoDaCategoria("saude"));
  assert.equal(rostoDaCategoria("Mercado").icone, "carrinho");
  const a = rostoDaCategoria("Academia"), b = rostoDaCategoria("Academia");
  assert.deepEqual(a, b);
  assert.ok(a.cor >= 1 && a.cor <= 7);
});

test("mesesAntes atravessa a virada do ano", () => {
  assert.equal(mesesAntes("2027-02", 3), "2026-11");
  assert.equal(mesesAntes("2026-12", 0), "2026-12");
});

test("histórico soma só a categoria, só gastos, e mostra meses vazios", () => {
  const estado = { lancamentos: [
    { tipo: "gasto", categoria: "Mercado", data: "2026-12-03", valor: 1000 },
    { tipo: "gasto", categoria: "Mercado", data: "2026-12-20", valor: 500 },
    { tipo: "gasto", categoria: "Mercado", data: "2026-10-01", valor: 700 },
    { tipo: "gasto", categoria: "Lazer", data: "2026-12-01", valor: 9999 },
    { tipo: "entrada", categoria: "Mercado", data: "2026-12-01", valor: 9999 },
    { tipo: "gasto", categoria: "Mercado", data: "2026-01-01", valor: 9999 },
  ] };
  const h = historicoCategoria({ estado, categoria: "Mercado", anoMes: "2026-12", meses: 3 });
  assert.deepEqual(h, [{ anoMes: "2026-10", valor: 700 }, { anoMes: "2026-11", valor: 0 }, { anoMes: "2026-12", valor: 1500 }]);
});
