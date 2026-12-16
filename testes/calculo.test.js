// Testes da conta do "pode gastar hoje". Rode com:  node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarData } from "../js/datas.js";
import { calcularDia } from "../js/calculo.js";

test("exemplo da conversa: dia 16, pagamento dia 31, gastou R$ 20", () => {
  const r = calcularDia({
    hoje: criarData(2026, 12, 16),
    dataProximoPagamento: criarData(2026, 12, 31),
    saldo: 120000 - 2000, // o saldo já está SEM o café de R$ 20
    gastoHoje: 2000,
    compromissos: 53504,
  });
  assert.equal(r.dias, 15);        // 16 a 30: no dia 31 já é dinheiro novo
  assert.equal(r.livre, 66496);    // R$ 664,96
  assert.equal(r.porDia, 4433);    // R$ 44,33 (arredondado para baixo)
  assert.equal(r.restaHoje, 2433); // R$ 24,33
  assert.equal(r.estourou, false);
});

test("o café não muda o valor por dia, só o 'resta hoje'", () => {
  const comum = { hoje: criarData(2026, 12, 16), dataProximoPagamento: criarData(2026, 12, 31), compromissos: 0 };
  const antes = calcularDia({ ...comum, saldo: 150000, gastoHoje: 0 });
  const depois = calcularDia({ ...comum, saldo: 145000, gastoHoje: 5000 });
  assert.equal(antes.porDia, depois.porDia);
  assert.equal(depois.restaHoje, antes.restaHoje - 5000);
});

test("passou do valor do dia → estourou", () => {
  const r = calcularDia({
    hoje: criarData(2026, 12, 16), dataProximoPagamento: criarData(2026, 12, 18),
    saldo: 0, gastoHoje: 10000, compromissos: 0,
  });
  assert.equal(r.porDia, 5000);
  assert.equal(r.restaHoje, -5000);
  assert.equal(r.estourou, true);
});

test("compromissos maiores que o saldo → no vermelho", () => {
  const r = calcularDia({
    hoje: criarData(2026, 12, 16), dataProximoPagamento: criarData(2026, 12, 31),
    saldo: 10000, gastoHoje: 0, compromissos: 30000,
  });
  assert.equal(r.noVermelho, true);
  assert.equal(r.livre, -20000);
});

test("véspera do pagamento conta como 1 dia (nunca divide por zero)", () => {
  const r = calcularDia({
    hoje: criarData(2026, 12, 30), dataProximoPagamento: criarData(2026, 12, 31),
    saldo: 5000, gastoHoje: 0, compromissos: 0,
  });
  assert.equal(r.dias, 1);
  assert.equal(r.porDia, 5000);
});
