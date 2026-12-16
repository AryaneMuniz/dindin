// devem.js — "me devem": quando você paga algo por alguém (ou divide uma conta), fica
// anotado quem deve e quanto. Quando a pessoa paga, vira uma entrada no saldo.
// Funções puras: devolvem um estado NOVO.
//
// estado.devem = [{ id, pessoa, valor, descricao, data, lancamentoId?, recebidoEm? }]
// Não entra no "pode gastar" antes de cair: dinheiro prometido não é dinheiro na conta.

import { chave } from "./datas.js";
import { adicionarLancamento } from "./lancamentos.js";

export function anotarDivida({ estado, divida }) {
  return { ...estado, devem: [...(estado.devem ?? []), { ...divida }] };
}

/** A pessoa pagou: entra no saldo (como uma entrada) e a dívida fica marcada. */
export function receberDivida({ estado, id, hoje, novoId, valor }) {
  const d = (estado.devem ?? []).find((x) => x.id === id);
  if (!d || d.recebidoEm) return estado;
  const recebido = valor ?? d.valor;
  const est = adicionarLancamento({ config: {}, estado, dados: {
    id: novoId(), tipo: "entrada", data: chave(hoje), valor: recebido,
    descricao: `${d.pessoa}: ${d.descricao}`, origem: `deve:${id}`, criadoEm: new Date().toISOString(),
  } });
  est.devem = est.devem.map((x) => (x.id === id ? { ...x, recebidoEm: chave(hoje), recebido } : x));
  return est;
}

/** Desfaz o "recebi" (o lançamento de entrada foi apagado). */
export function desfazerRecebimento(estado, id) {
  return { ...estado, devem: (estado.devem ?? []).map((x) => {
    if (x.id !== id) return x;
    const { recebidoEm, recebido, ...resto } = x;
    return resto;
  }) };
}

export function apagarDivida({ estado, id }) {
  return { ...estado, devem: (estado.devem ?? []).filter((x) => x.id !== id) };
}

/** As que ainda faltam receber, por pessoa: [{ pessoa, total, itens }]. */
export function emAberto(estado) {
  const porPessoa = new Map();
  for (const d of estado.devem ?? []) {
    if (d.recebidoEm) continue;
    const g = porPessoa.get(d.pessoa) ?? { pessoa: d.pessoa, total: 0, itens: [] };
    g.total += d.valor;
    g.itens.push(d);
    porPessoa.set(d.pessoa, g);
  }
  return [...porPessoa.values()].sort((a, b) => b.total - a.total);
}
