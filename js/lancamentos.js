// lancamentos.js — gastos e entradas. Funções puras: devolvem um estado NOVO.
//
// Um lançamento:
// { id, tipo: "gasto" | "entrada", data: "2026-12-16", valor (centavos),
//   categoria, descricao, forma: "debito" | "credito", cartaoId,
//   parcelas: [{ fatura: "2027-01-10", valor }]   ← só no crédito }
//
// O que cada um faz com o dinheiro:
//   gasto no débito/pix → sai do saldo na hora
//   gasto no crédito    → o saldo NÃO muda; cada parcela entra na sua fatura
//                         (e a fatura é um compromisso: o dinheiro fica "separado")
//   entrada             → soma no saldo
// Apagar um lançamento faz exatamente o contrário — por isso as parcelas ficam
// gravadas no próprio lançamento: assim sabemos de quais faturas tirar.

import { chave } from "./datas.js";
import { parcelasDaCompra, faturaAtual } from "./cartoes.js";

export function adicionarLancamento({ config, estado, dados }) {
  const est = structuredClone(estado);
  const l = { ...dados };

  if (l.tipo === "entrada") {
    est.saldo = { ...est.saldo, valor: est.saldo.valor + l.valor };
  } else if (l.forma === "credito") {
    const cartao = config.cartoes.find((c) => c.id === l.cartaoId);
    l.parcelas = parcelasDaCompra(cartao, lerData(l.data), l.valor, l.nParcelas ?? 1);
    est.faturas[cartao.id] ??= {};
    for (const p of l.parcelas) {
      est.faturas[cartao.id][p.fatura] = (est.faturas[cartao.id][p.fatura] ?? 0) + p.valor;
    }
  } else {
    est.saldo = { ...est.saldo, valor: est.saldo.valor - l.valor };
  }
  delete l.nParcelas;
  est.lancamentos.push(l);
  return est;
}

export function removerLancamento({ estado, id }) {
  const l = estado.lancamentos.find((x) => x.id === id);
  if (!l) return estado;
  const est = structuredClone(estado);
  if (l.tipo === "entrada") {
    est.saldo = { ...est.saldo, valor: est.saldo.valor - l.valor };
  } else if (l.forma === "credito") {
    for (const p of l.parcelas ?? []) {
      const faturas = (est.faturas[l.cartaoId] ??= {});
      faturas[p.fatura] = (faturas[p.fatura] ?? 0) - p.valor;
    }
  } else {
    est.saldo = { ...est.saldo, valor: est.saldo.valor + l.valor };
  }
  // Era uma entrada programada já recebida: ela volta a ficar "a receber".
  if (l.origem && est.recebidos) delete est.recebidos[l.origem];
  if (l.origem?.startsWith("deve:") && est.devem) {
    const id = l.origem.slice(5);
    est.devem = est.devem.map((x) => { if (x.id !== id) return x; const { recebidoEm, recebido, ...resto } = x; return resto; });
  }
  est.lancamentos = est.lancamentos.filter((x) => x.id !== id);
  return est;
}

/**
 * Editar = desfazer o antigo e lançar de novo com os dados novos (mesmo id e mesma hora
 * de criação). Assim saldo e faturas ficam certos sem conta especial. Se era uma entrada
 * programada já recebida, ela continua recebida (com o valor novo).
 */
export function editarLancamento({ config, estado, id, dados }) {
  const antigo = estado.lancamentos.find((x) => x.id === id);
  if (!antigo) return estado;
  const sem = removerLancamento({ estado, id });
  const est = adicionarLancamento({ config, estado: sem,
    dados: { ...dados, id, criadoEm: antigo.criadoEm, ...(antigo.origem ? { origem: antigo.origem } : {}) } });
  if (antigo.origem) est.recebidos[antigo.origem] = { ...(estado.recebidos?.[antigo.origem] ?? {}), valor: dados.valor };
  return est;
}

/**
 * Quanto os lançamentos de HOJE pesam no "pode gastar hoje".
 * Débito: o valor inteiro. Crédito: só as parcelas que caem em faturas que já
 * contam (até a fatura atual) — normalmente só a 1ª parcela.
 */
export function gastoDoDia({ config, estado, hoje }) {
  const k = chave(hoje);
  let total = 0;
  for (const l of estado.lancamentos) {
    if (l.data !== k || l.tipo !== "gasto") continue;
    if (l.forma !== "credito") { total += l.valor; continue; }
    const cartao = config.cartoes.find((c) => c.id === l.cartaoId);
    const limite = cartao ? faturaAtual(cartao, hoje) : "";
    for (const p of l.parcelas ?? []) if (p.fatura <= limite) total += p.valor;
  }
  return total;
}

/** Soma das parcelas que estão em faturas FUTURAS (ainda não pesam no dia a dia). */
export function parcelasFuturas({ config, estado, hoje }) {
  let total = 0;
  for (const cartao of config.cartoes ?? []) {
    const limite = faturaAtual(cartao, hoje);
    for (const [fatura, valor] of Object.entries(estado.faturas?.[cartao.id] ?? {})) {
      if (fatura > limite && valor > 0) total += valor;
    }
  }
  return total;
}

function lerData(texto) {
  const [a, m, d] = texto.split("-").map(Number);
  return new Date(a, m - 1, d);
}
