// categorias.js — o "rostinho" de cada categoria (ícone + cor) e o histórico mês a mês.
// A cor segue a CATEGORIA, nunca a posição na lista: Mercado é sempre verde,
// mesmo que um mês ele seja o 1º e no outro o 4º. O nome vai sempre junto (cor nunca sozinha).

import { icone } from "./icones.js";

const normal = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// [ícone, cor] das categorias que já vêm no app. Cores 1–7 = paleta do CSS (--cat-N); 0 = cinza.
const CONHECIDAS = {
  "mercado": ["carrinho", 6],
  "comida fora": ["talher", 2],
  "transporte": ["carro", 1],
  "casa": ["casa", 4],
  "saude": ["coracao", 3],
  "pet": ["pata", 2],
  "lazer": ["estrela", 5],
  "compras": ["sacola", 7],
  "beleza": ["brilho", 5],
  "outros": ["etiqueta", 0],
  "entrada": ["entrada", 6],
  "me devem": ["pessoa", 7],
};

/** Categoria criada pela pessoa: cor fixa tirada do nome (o mesmo nome dá sempre a mesma cor). */
function corDoNome(nome) {
  let h = 0;
  for (const ch of normal(nome)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (h % 7) + 1;
}

/** { icone, cor } da categoria. */
export function rostoDaCategoria(nome) {
  const [ic, cor] = CONHECIDAS[normal(nome)] ?? ["etiqueta", corDoNome(nome)];
  return { icone: ic, cor };
}

/** O selinho redondo com o ícone na cor da categoria. */
export function seloCategoria(nome) {
  const r = rostoDaCategoria(nome);
  return `<span class="selo-cat" style="--c: var(--cat-${r.cor})" aria-hidden="true">${icone(r.icone)}</span>`;
}

/** "2026-12" − n meses → "2026-08" */
export function mesesAntes(anoMes, n) {
  const [a, m] = anoMes.split("-").map(Number);
  const d = new Date(a, m - 1 - n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Quanto a categoria gastou em cada um dos últimos `meses` meses (terminando em anoMes). */
export function historicoCategoria({ estado, categoria, anoMes, meses = 6 }) {
  const lista = Array.from({ length: meses }, (_, i) => ({ anoMes: mesesAntes(anoMes, meses - 1 - i), valor: 0 }));
  const porMes = new Map(lista.map((x) => [x.anoMes, x]));
  for (const l of estado.lancamentos ?? []) {
    if (l.tipo !== "gasto" || l.categoria !== categoria) continue;
    const x = porMes.get(l.data.slice(0, 7));
    if (x) x.valor += l.valor;
  }
  return lista;
}
