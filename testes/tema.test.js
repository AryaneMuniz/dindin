import { test } from "node:test";
import assert from "node:assert/strict";
import { temaResolvido, temaEscolhido } from "../js/tema.js";

test("automático segue o aparelho; claro e escuro ficam fixos", () => {
  assert.equal(temaResolvido("auto", true), "escuro");
  assert.equal(temaResolvido("auto", false), "claro");
  assert.equal(temaResolvido("claro", true), "claro");
  assert.equal(temaResolvido("escuro", false), "escuro");
});

test("sem escolha salva, começa no automático", () => {
  assert.equal(temaEscolhido(), "auto");
});
