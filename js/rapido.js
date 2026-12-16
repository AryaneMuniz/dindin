// rapido.js — "gasto rápido": os gastos que se repetem viram botões de um toque.
// Função pura: olha os lançamentos dos últimos 60 dias e acha as combinações iguais
// (mesma categoria, descrição, valor e forma de pagamento) que aconteceram 2+ vezes.

import { chave, somarDias } from "./datas.js";

export function atalhos({ estado, hoje, quantos = 4 }) {
  const desde = chave(somarDias(hoje, -60));
  const grupos = new Map();
  for (const l of estado.lancamentos ?? []) {
    if (l.tipo !== "gasto" || l.data < desde) continue;
    if ((l.parcelas?.length ?? 1) > 1) continue; // parcelado não vira atalho
    const k = [l.categoria, l.descricao ?? "", l.valor, l.forma, l.cartaoId ?? ""].join("|");
    const g = grupos.get(k) ?? { vezes: 0, ultima: "", modelo: l };
    g.vezes++;
    if (l.data >= g.ultima) { g.ultima = l.data; g.modelo = l; }
    grupos.set(k, g);
  }
  return [...grupos.values()]
    .filter((g) => g.vezes >= 2)
    .sort((a, b) => b.vezes - a.vezes || b.ultima.localeCompare(a.ultima))
    .slice(0, quantos)
    .map(({ modelo: l, vezes }) => ({
      nome: l.descricao || l.categoria, vezes,
      dados: { tipo: "gasto", valor: l.valor, categoria: l.categoria, descricao: l.descricao ?? "",
               forma: l.forma, cartaoId: l.cartaoId ?? null, nParcelas: 1 },
    }));
}
