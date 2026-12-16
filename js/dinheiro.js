// dinheiro.js — converte o que a pessoa digita em centavos, e centavos em "R$".
// Lembrete: dentro do app TODO valor é centavo inteiro (R$ 41,56 = 4156).

/**
 * "1.234,56" → 123456 · "1234.5" → 123450 · "50" → 5000 · "-20,5" → -2050
 * Devolve null se não der para entender.
 */
export function paraCentavos(texto) {
  if (typeof texto === "number") return Math.round(texto * 100);
  let t = String(texto ?? "").trim().replace(/R\$|\s/g, "");
  if (!t) return null;
  if (t.includes(",")) {
    // Jeito brasileiro: vírgula é o decimal, ponto é separador de milhar.
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) {
    // "1.234" sem vírgula: é mil duzentos e trinta e quatro, não 1,234.
    t = t.replace(/\./g, "");
  }
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/**
 * Continha no campo de valor: "12+8,50-3" vira 1750 centavos.
 * Só + e -. Cada pedaço é lido por paraCentavos (vírgula ou ponto). Sem conta = paraCentavos.
 * Um "+" sobrando no fim (a pessoa ainda está digitando) é ignorado.
 */
export function calcularValor(texto) {
  const t = String(texto ?? "").replace(/R\$|\s/g, "");
  if (!/\d[+\-]/.test(t)) return paraCentavos(t);
  let total = 0;
  for (const pedaco of t.match(/[+\-]?[^+\-]+/g) ?? []) {
    const v = paraCentavos(pedaco.replace(/^[+\-]/, ""));
    if (v == null) return null;
    total += pedaco[0] === "-" ? -v : v;
  }
  return total;
}

const formatador = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 4156 → "R$ 41,56" */
export function reais(centavos) {
  return formatador.format((centavos ?? 0) / 100);
}

/** 4156 → "41,56" (para preencher um campo de formulário). */
export function paraCampo(centavos) {
  if (centavos == null) return "";
  return (centavos / 100).toFixed(2).replace(".", ",");
}
