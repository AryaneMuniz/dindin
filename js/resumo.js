// resumo.js — o "Resumo Economia" da planilha: por mês, quanto entrou, quanto foi para o
// dia a dia, para contas e faturas, quanto foi guardado/investido e a % de economia.
// Função pura: só lê o estado (o que ACONTECEU), nada de projeção.
// Compra no crédito NÃO soma com a fatura paga: ela aparece em "credito" (o que você
// comprou) e o dinheiro sai depois, quando a fatura é paga (em "faturas").

import { faturaAtual } from "./cartoes.js";
import { chave, somarDias } from "./datas.js";
import { gastoDoDia } from "./lancamentos.js";

/**
 * Sequência: quantos dias seguidos (até ontem) o gasto do dia ficou dentro do
 * combinado daquele dia. O combinado é anotado na 1ª vez que o app abre no dia
 * (estado.combinado["2026-12-16"] = porDia), então a conta começa a partir daí.
 */
export function sequencia({ config, estado, hoje }) {
  const comb = estado.combinado ?? {};
  let n = 0;
  for (let d = somarDias(hoje, -1); chave(d) in comb; d = somarDias(d, -1)) {
    if (gastoDoDia({ config, estado, hoje: d }) > comb[chave(d)]) break;
    n++;
  }
  return n;
}

/** Anota o combinado de hoje (uma vez por dia); guarda só os últimos 90 dias. */
export function anotarCombinado(estado, hoje, porDia) {
  const k = chave(hoje);
  if (estado.combinado?.[k] != null) return estado;
  const desde = chave(somarDias(hoje, -90));
  const combinado = Object.fromEntries(Object.entries(estado.combinado ?? {}).filter(([d]) => d >= desde));
  combinado[k] = porDia;
  return { ...estado, combinado };
}

/**
 * O que já está preso nas faturas dos próximos meses (parcelas e compras antigas),
 * depois da fatura de agora. [{ anoMes: "2027-02", valor }] em ordem.
 */
export function comprometido({ config, estado, hoje }) {
  const porMes = new Map();
  for (const cartao of config.cartoes ?? []) {
    const atual = faturaAtual(cartao, hoje);
    for (const [venc, v] of Object.entries(estado.faturas?.[cartao.id] ?? {})) {
      if (venc <= atual || !(v > 0) || estado.pagos?.[`fatura:${cartao.id}:${venc}`]) continue;
      const m = venc.slice(0, 7);
      porMes.set(m, (porMes.get(m) ?? 0) + v);
    }
  }
  return [...porMes].sort(([a], [b]) => a.localeCompare(b)).map(([anoMes, valor]) => ({ anoMes, valor }));
}

/** @param anoMes "2026-12" */
export function resumoDoMes({ estado, anoMes }) {
  const doMes = (data) => typeof data === "string" && data.startsWith(anoMes);
  let entradas = 0, diaADia = 0, credito = 0, contas = 0, faturas = 0, guardado = 0;
  for (const l of estado.lancamentos ?? []) {
    if (!doMes(l.data)) continue;
    if (l.tipo === "entrada") entradas += l.valor;
    else if (l.forma === "credito") credito += l.valor;
    else diaADia += l.valor;
  }
  // Pagamentos confirmados ("Caiu o Salário?"). As programadas já viraram lançamento.
  for (const [k, r] of Object.entries(estado.recebidos ?? {})) {
    if (!k.startsWith("prog:") && doMes(r.em)) entradas += r.valor ?? 0;
  }
  for (const [id, p] of Object.entries(estado.pagos ?? {})) {
    if (!doMes(p.em)) continue;
    if (id.startsWith("meta:") || id.startsWith("obj:")) guardado += p.valor;
    else if (id.startsWith("fatura:")) faturas += p.valor;
    else contas += p.valor;
  }
  return { anoMes, entradas, diaADia, credito, contas, faturas, guardado, economia: entradas > 0 ? guardado / entradas : null };
}

/** Gasto por categoria entre duas datas ("2026-12-01".."2026-12-16", inclusive). */
export function gastoPorCategoria({ estado, de, ate }) {
  const m = new Map();
  for (const l of estado.lancamentos ?? []) {
    if (l.tipo !== "gasto" || l.data < de || l.data > ate) continue;
    m.set(l.categoria, (m.get(l.categoria) ?? 0) + l.valor);
  }
  return m;
}

/**
 * Comparação justa com o mês anterior: no mês que ainda está correndo, compara só até o
 * mesmo dia (dia 16 com dia 16); mês que já acabou, o mês inteiro.
 * @returns {{ atual: Map, anterior: Map, ateDia: number|null, mesAnterior: "2026-11" }}
 */
export function compararComMesAnterior({ estado, anoMes, hoje }) {
  const [a, m] = anoMes.split("-").map(Number);
  const ant = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
  const hojeK = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
  const ateDia = anoMes === hojeK ? hoje.getDate() : null;
  const dd = (d) => String(d).padStart(2, "0");
  return {
    atual: gastoPorCategoria({ estado, de: `${anoMes}-01`, ate: `${anoMes}-${ateDia ? dd(ateDia) : "31"}` }),
    anterior: gastoPorCategoria({ estado, de: `${ant}-01`, ate: `${ant}-${ateDia ? dd(ateDia) : "31"}` }),
    ateDia, mesAnterior: ant,
  };
}

export function resumoDoAno({ estado, ano }) {
  const meses = Array.from({ length: 12 }, (_, i) => resumoDoMes({ estado, anoMes: `${ano}-${String(i + 1).padStart(2, "0")}` }));
  const total = meses.reduce((t, m) => ({
    entradas: t.entradas + m.entradas, diaADia: t.diaADia + m.diaADia, credito: t.credito + m.credito,
    contas: t.contas + m.contas, faturas: t.faturas + m.faturas, guardado: t.guardado + m.guardado,
  }), { entradas: 0, diaADia: 0, credito: 0, contas: 0, faturas: 0, guardado: 0 });
  total.economia = total.entradas > 0 ? total.guardado / total.entradas : null;
  return { meses, total };
}
