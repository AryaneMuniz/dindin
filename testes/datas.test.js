// Testes das regras de calendário. Rode com:  node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  criarData, chave, pascoa, feriadosNacionais, ehDiaUtil, enesimoDiaUtil,
  pagamentosEntre, proximoPagamento, pagamentoAtual,
} from "../js/datas.js";

const k = chave; // atalho: compara datas como texto "AAAA-MM-DD"

test("Páscoa e feriados móveis de 2027", () => {
  assert.equal(k(pascoa(2027)), "2027-03-28");
  const f = feriadosNacionais(2027);
  assert.ok(f.has("2027-02-08"), "Carnaval segunda");
  assert.ok(f.has("2027-02-09"), "Carnaval terça");
  assert.ok(f.has("2027-03-26"), "Sexta-feira Santa");
  assert.ok(f.has("2027-05-27"), "Corpus Christi");
  assert.ok(f.has("2027-11-20"), "Consciência Negra");
});

test("dia útil: fim de semana e feriado não contam", () => {
  assert.equal(ehDiaUtil(criarData(2027, 1, 1)), false);  // feriado (sexta)
  assert.equal(ehDiaUtil(criarData(2027, 1, 2)), false);  // sábado
  assert.equal(ehDiaUtil(criarData(2027, 1, 4)), true);   // segunda comum
});

test("5º dia útil de janeiro/2027 é 08/01 (o dia 1 é feriado)", () => {
  assert.equal(k(enesimoDiaUtil(2027, 1, 5)), "2027-01-08");
});

const base = { seNaoForDiaUtil: "antecipa", inicio: "2026-01-01", fim: null, ajustes: {} };

test("último dia do mês num domingo é antecipado para sexta", () => {
  const regra = { ...base, nome: "Salário", tipo: "ultimo_dia" };
  const [p] = pagamentosEntre([regra], criarData(2027, 1, 20), criarData(2027, 2, 5));
  assert.equal(k(p.data), "2027-01-29"); // 31/01/2027 é domingo
});

test("dia 15 num sábado: antecipa vai para sexta, adia vai para segunda", () => {
  const antecipa = { ...base, nome: "A", tipo: "dia_fixo", dia: 15 };
  const adia = { ...antecipa, seNaoForDiaUtil: "adia" };
  const de = criarData(2027, 5, 1), ate = criarData(2027, 5, 31);
  assert.equal(k(pagamentosEntre([antecipa], de, ate)[0].data), "2027-05-14");
  assert.equal(k(pagamentosEntre([adia], de, ate)[0].data), "2027-05-17");
});

test("dia 31 em fevereiro vira o último dia de fevereiro", () => {
  const regra = { ...base, nome: "X", tipo: "dia_fixo", dia: 31, seNaoForDiaUtil: "mantem" };
  const [p] = pagamentosEntre([regra], criarData(2027, 2, 1), criarData(2027, 2, 28));
  assert.equal(k(p.data), "2027-02-28");
});

test("semanal a cada 2 semanas a partir da 1ª data", () => {
  const regra = { ...base, nome: "Freela", tipo: "semanal", aCadaSemanas: 2, inicio: "2027-01-08" };
  const lista = pagamentosEntre([regra], criarData(2027, 1, 1), criarData(2027, 2, 10));
  assert.deepEqual(lista.map((p) => k(p.data)), ["2027-01-08", "2027-01-22", "2027-02-05"]);
});

test("troca de emprego: regra antiga termina, nova começa", () => {
  const antigo = { ...base, nome: "Antigo", tipo: "ultimo_dia", fim: "2027-03-31" };
  const novo = { ...base, nome: "Novo", tipo: "dia_util", n: 5, inicio: "2027-04-01" };
  const lista = pagamentosEntre([antigo, novo], criarData(2027, 3, 1), criarData(2027, 5, 31));
  assert.deepEqual(
    lista.map((p) => `${p.regra.nome} ${k(p.data)}`),
    ["Antigo 2027-03-31", "Novo 2027-04-07", "Novo 2027-05-07"],
  );
});

test("ajuste manual: 'este mês caiu em outro dia'", () => {
  const regra = { ...base, nome: "Salário", tipo: "ultimo_dia", ajustes: { "2027-04-30": "2027-04-28" } };
  const [p] = pagamentosEntre([regra], criarData(2027, 4, 1), criarData(2027, 4, 30));
  assert.equal(k(p.data), "2027-04-28");
});

test("próximo e atual: no dia do pagamento, o próximo já é o seguinte", () => {
  const regras = [
    { ...base, nome: "Adiantamento", tipo: "dia_fixo", dia: 15 },
    { ...base, nome: "Salário", tipo: "ultimo_dia" },
  ];
  const dia15 = criarData(2026, 12, 15); // terça
  assert.equal(proximoPagamento(regras, dia15).regra.nome, "Salário");
  assert.equal(k(proximoPagamento(regras, dia15).data), "2026-12-31");
  assert.equal(pagamentoAtual(regras, dia15).regra.nome, "Adiantamento");
});
