// Conta fixa que muda o dia do vencimento a partir de um mês. Valores inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarData, chave, diaDaConta, proximoVencimentoDaConta } from "../js/datas.js";
import { eventosFuturos } from "../js/projecao.js";

const agua = { id: "agua", nome: "Água", valor: 5000, dia: 5, mudaEm: "2027-02", diaNovo: 15 };

test("antes do mês da mudança vale o dia antigo; dali em diante, o novo", () => {
  assert.equal(diaDaConta(agua, 2027, 1), 5);
  assert.equal(diaDaConta(agua, 2027, 2), 15);
  assert.equal(diaDaConta(agua, 2028, 1), 15);
  assert.equal(diaDaConta({ dia: 7 }, 2027, 3), 7); // sem mudança
});

test("próximo vencimento atravessa a mudança", () => {
  assert.equal(chave(proximoVencimentoDaConta(agua, criarData(2026, 12, 18))), "2027-01-05");
  assert.equal(chave(proximoVencimentoDaConta(agua, criarData(2027, 1, 6))), "2027-02-15");
});

test("na projeção: 05/01 e depois 15/02, 15/03 (sem pagamento ligado)", () => {
  const config = { pagamentos: [], cartoes: [], contasFixas: [agua] };
  const estado = { saldo: { valor: 100000, data: "2026-12-18" }, lancamentos: [], pagos: {} };
  const ev = eventosFuturos({ config, estado, hoje: criarData(2026, 12, 18), ate: criarData(2027, 3, 31) })
    .filter((e) => e.tipo === "conta").map((e) => chave(e.data));
  assert.deepEqual(ev, ["2027-01-05", "2027-02-15", "2027-03-15"]);
});
