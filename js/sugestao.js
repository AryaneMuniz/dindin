// sugestao.js — o app aprende com o que você já lançou. Funções puras.
//   sugerirCategoria: digitou "uber" → Transporte (a categoria da última vez)
//   descricoesFrequentes: as descrições que mais usa, para o campo completar sozinho
//   avisosDeLimite: categorias perto (80%+) ou acima do limite no mês

/** Sem acento, minúsculo, sem espaço sobrando: "  Padaría " → "padaria". */
export const normal = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Categoria para uma descrição. Procura do mais recente para o mais antigo:
 * 1º a mesma descrição; senão, uma que comece com o que foi digitado (3+ letras).
 * Sem nada parecido: null (o app não chuta).
 */
export function sugerirCategoria(lancamentos, texto) {
  const t = normal(texto);
  if (t.length < 3) return null;
  const gastos = (lancamentos ?? []).filter((l) => l.tipo === "gasto" && l.descricao && l.categoria)
    .sort((a, b) => (b.data + (b.criadoEm ?? "")).localeCompare(a.data + (a.criadoEm ?? "")));
  const igual = gastos.find((l) => normal(l.descricao) === t);
  if (igual) return igual.categoria;
  return gastos.find((l) => normal(l.descricao).startsWith(t))?.categoria ?? null;
}

/** As descrições mais usadas (a grafia da última vez), para o autocompletar. */
export function descricoesFrequentes(lancamentos, quantas = 40) {
  const contagem = new Map();
  for (const l of lancamentos ?? []) {
    if (l.tipo !== "gasto" || !l.descricao) continue;
    const k = normal(l.descricao);
    const c = contagem.get(k) ?? { texto: l.descricao, vezes: 0, ultima: "" };
    c.vezes++;
    if (l.data >= c.ultima) { c.ultima = l.data; c.texto = l.descricao; }
    contagem.set(k, c);
  }
  return [...contagem.values()].sort((a, b) => b.vezes - a.vezes || b.ultima.localeCompare(a.ultima))
    .slice(0, quantas).map((c) => c.texto);
}

/** Quanto foi gasto por categoria num mês ("2026-12"). */
export function gastoNoMes(lancamentos, anoMes) {
  const m = new Map();
  for (const l of lancamentos ?? []) {
    if (l.tipo === "gasto" && l.data.startsWith(anoMes)) m.set(l.categoria, (m.get(l.categoria) ?? 0) + l.valor);
  }
  return m;
}

/** [{ categoria, gasto, limite, uso (0..), passou }] das categorias com 80%+ do limite. */
export function avisosDeLimite({ config, estado, anoMes }) {
  const gasto = gastoNoMes(estado.lancamentos, anoMes);
  return Object.entries(config.limites ?? {})
    .map(([categoria, limite]) => {
      const g = gasto.get(categoria) ?? 0;
      return { categoria, gasto: g, limite, uso: g / limite, passou: g > limite };
    })
    .filter((a) => a.limite > 0 && a.uso >= 0.8)
    .sort((a, b) => b.uso - a.uso);
}
