// grafico.js — gráfico de linha do saldo no fim de cada mês (aba Futuro).
// SVG feito à mão: uma série só (sem legenda), linha de 2px, área clarinha, ponto no fim
// com o valor escrito, linha tracejada no R$ 0 quando o saldo fica negativo.
// Tocar num mês mostra o valor dele embaixo (é o "tooltip" no celular).

import { reais } from "./dinheiro.js";
import { esc } from "./ui.js";

const mesCurto = new Intl.DateTimeFormat("pt-BR", { month: "short" });

/** @param pontos [{ rotulo: Date, valor: centavos }] */
export function graficoSaldo(pontos, selecionado = pontos.length - 1) {
  if (pontos.length < 2) return "";
  const L = 340, A = 150, m = { e: 8, d: 8, t: 14, b: 22 };
  const valores = pontos.map((p) => p.valor);
  const min = Math.min(0, ...valores), max = Math.max(0, ...valores);
  const faixa = max - min || 1;
  const x = (i) => m.e + (i * (L - m.e - m.d)) / (pontos.length - 1);
  const y = (v) => m.t + ((max - v) * (A - m.t - m.b)) / faixa;
  const linha = pontos.map((p, i) => `${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`).join(" ");
  const area = `${x(0)},${y(0)} ${linha} ${x(pontos.length - 1)},${y(0)}`;
  const temNegativo = min < 0;
  const sel = pontos[selecionado];
  const largura = (L - m.e - m.d) / (pontos.length - 1);
  // Rótulos do eixo: um a cada 3 meses (cabe no celular), sempre o 1º.
  const rotulos = pontos.map((p, i) => (i % 3 === 0 ? `<text x="${x(i)}" y="${A - 6}" text-anchor="middle">${esc(mesCurto.format(p.rotulo).replace(".", ""))}</text>` : "")).join("");

  return `
    <figure class="grafico">
      <svg viewBox="0 0 ${L} ${A}" role="img" aria-label="Saldo no fim de cada mês">
        <line class="base" x1="${m.e}" x2="${L - m.d}" y1="${A - m.b}" y2="${A - m.b}"/>
        ${temNegativo ? `<line class="zero" x1="${m.e}" x2="${L - m.d}" y1="${y(0)}" y2="${y(0)}"/><text class="zero-txt" x="${L - m.d}" y="${y(0) - 4}" text-anchor="end">R$ 0</text>` : ""}
        <polygon class="area" points="${area}"/>
        <polyline class="linha" points="${linha}"/>
        ${pontos.map((p, i) => p.valor < 0 ? `<circle class="ponto neg" cx="${x(i)}" cy="${y(p.valor)}" r="4"/>` : "").join("")}
        <circle class="ponto" cx="${x(selecionado)}" cy="${y(sel.valor)}" r="5"/>
        ${rotulos}
        ${pontos.map((_, i) => `<rect class="alvo" data-ponto="${i}" x="${x(i) - largura / 2}" y="0" width="${largura}" height="${A}"/>`).join("")}
      </svg>
      <figcaption><span class="nome-mes">${esc(new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(sel.rotulo))}</span>
        <strong class="${sel.valor < 0 ? "negativo" : ""}">${reais(sel.valor)}</strong></figcaption>
    </figure>`;
}
