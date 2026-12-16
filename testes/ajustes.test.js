// Testes dos ajustes de 16/12: pagar sem descontar do saldo e entradas programadas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarData } from "../js/datas.js";
import { marcarPago, desmarcarPago } from "../js/acoes.js";
import { entradasAReceber } from "../js/compromissos.js";
import { estadoVazio } from "../js/armazenamento.js";

const dia16 = criarData(2026, 12, 16);
const conta = { id: "conta:al:2026-12-15", tipo: "conta", nome: "Aluguel", valor: 40000 };
const comSaldo = () => ({ ...estadoVazio(), saldo: { valor: 100000, em: "2026-12-16" } });

test("'o saldo já está certo': marca como pago sem tirar do saldo", () => {
  const { estado } = marcarPago({ config: {}, estado: comSaldo(), item: conta, hoje: dia16, descontar: false });
  assert.equal(estado.saldo.valor, 100000);
  assert.equal(estado.pagos[conta.id].descontou, false);
  // desmarcar também não mexe no saldo (não tinha tirado)
  const desfeito = desmarcarPago({ config: {}, estado, item: conta, hoje: dia16 });
  assert.equal(desfeito.estado.saldo.valor, 100000);
});

test("'paguei agora' continua tirando do saldo (e desmarcar devolve)", () => {
  const { estado } = marcarPago({ config: {}, estado: comSaldo(), item: conta, hoje: dia16 });
  assert.equal(estado.saldo.valor, 60000);
  assert.equal(desmarcarPago({ config: {}, estado, item: conta, hoje: dia16 }).estado.saldo.valor, 100000);
});

test("entradas programadas: vencida, contando e já recebida", () => {
  const config = {
    entradasProgramadas: [
      { id: "13", nome: "13º 2ª parcela", valor: 120000, data: "2026-12-18", contarAntes: true },
      { id: "rest", nome: "Restituição", valor: 50000, data: "2027-01-20", contarAntes: true }, // depois do pagamento
      { id: "freela", nome: "Freela", valor: 30000, data: "2026-12-16", contarAntes: false },
      { id: "velha", nome: "Já caiu", valor: 1000, data: "2026-12-01", contarAntes: false },
    ],
  };
  const estado = { ...estadoVazio(), recebidos: { "prog:velha": { valor: 1000 } } };
  const proximo = { data: criarData(2026, 12, 31) };
  const lista = entradasAReceber({ config, estado, hoje: dia16, proximo });
  const porId = Object.fromEntries(lista.map((e) => [e.id, e]));

  assert.equal(lista.length, 3, "a já recebida não aparece");
  assert.equal(porId["13"].contando, true);
  assert.equal(porId["13"].vencida, false);
  assert.equal(porId.rest.contando, false, "cai depois do próximo pagamento: não ajuda agora");
  assert.equal(porId.freela.vencida, true, "é hoje: o app pergunta se caiu");
  assert.equal(porId.freela.contando, false);
});
