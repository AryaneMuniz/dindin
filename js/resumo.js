// resumo.js — o "Resumo Economia" da planilha: por mês, quanto entrou, quanto foi para o
// dia a dia, para contas e faturas, quanto foi guardado/investido e a % de economia.
// Função pura: só lê o estado (o que ACONTECEU), nada de projeção.
// Compra no crédito NÃO soma com a fatura paga: ela aparece em "credito" (o que você
// comprou) e o dinheiro sai depois, quando a fatura é paga (em "faturas").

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
    if (id.startsWith("meta:")) guardado += p.valor;
    else if (id.startsWith("fatura:")) faturas += p.valor;
    else contas += p.valor;
  }
  return { anoMes, entradas, diaADia, credito, contas, faturas, guardado, economia: entradas > 0 ? guardado / entradas : null };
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
