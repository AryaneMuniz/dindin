// gastos.js — tela "Gastos do mês": total por categoria, crédito × débito e a lista,
// com a opção de apagar um lançamento (que desfaz o efeito no saldo / na fatura).

import { carregar, salvarEstado } from "./armazenamento.js";
import { removerLancamento } from "./lancamentos.js";
import { hoje, lerChave } from "./datas.js";
import { reais } from "./dinheiro.js";
import { esc, $, diaCurto } from "./ui.js";

const nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const diaSemana = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });

let mesVisto = null; // "2026-12" — lembra o mês aberto enquanto o app está aberto

export function mostrarGastos(raiz, irPara) {
  const { config, estado } = carregar();
  const h = hoje();
  mesVisto ??= `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}`;
  const [ano, mes] = mesVisto.split("-").map(Number);
  const cartoes = new Map((config.cartoes ?? []).map((c) => [c.id, c.nome]));

  const doMes = estado.lancamentos
    .filter((l) => l.data.startsWith(mesVisto))
    .sort((a, b) => b.data.localeCompare(a.data) || (b.criadoEm ?? "").localeCompare(a.criadoEm ?? ""));
  const gastos = doMes.filter((l) => l.tipo === "gasto");
  const total = gastos.reduce((s, l) => s + l.valor, 0);
  const noCredito = gastos.filter((l) => l.forma === "credito");

  const porCategoria = new Map();
  for (const l of gastos) porCategoria.set(l.categoria, (porCategoria.get(l.categoria) ?? 0) + l.valor);
  const categorias = [...porCategoria].sort((a, b) => b[1] - a[1]);

  // Agrupa a lista por dia
  const porDia = new Map();
  for (const l of doMes) (porDia.get(l.data) ?? porDia.set(l.data, []).get(l.data)).push(l);

  raiz.innerHTML = `
    <header class="topo linha-topo">
      <button type="button" class="link" data-nav="voltar">← Voltar</button>
      <h1 class="titulo-tela">Gastos</h1><span></span>
    </header>

    <div class="linha-topo mes">
      <button type="button" class="secundario" data-mes="-1" aria-label="Mês anterior">‹</button>
      <strong class="nome-mes">${nomeMes.format(new Date(ano, mes - 1, 1))}</strong>
      <button type="button" class="secundario" data-mes="1" aria-label="Próximo mês">›</button>
    </div>

    <section class="bloco">
      <div class="linha-bloco"><span>Total gasto</span><strong>${reais(total)}</strong></div>
      ${gastos.length ? `<div class="linha-bloco"><span>No crédito</span><strong>${noCredito.length} de ${gastos.length} compras · ${reais(noCredito.reduce((s, l) => s + l.valor, 0))}</strong></div>` : ""}
      ${categorias.map(([cat, v]) => `
        <div class="categoria">
          <div class="linha-bloco"><span>${esc(cat)}</span><strong>${reais(v)}</strong></div>
          <div class="progresso"><span style="width:${(v / categorias[0][1]) * 100}%"></span></div>
        </div>`).join("")}
      ${gastos.length ? "" : '<p class="apagado pequeno">Nenhum gasto lançado neste mês.</p>'}
    </section>

    ${[...porDia].map(([data, itens]) => `
    <section class="bloco">
      <h2 class="dia">${diaSemana.format(lerChave(data))}</h2>
      <ul class="lancamentos">${itens.map((l) => itemHtml(l, cartoes)).join("")}</ul>
    </section>`).join("")}`;

  raiz.onclick = (e) => {
    if (e.target.closest('[data-nav="voltar"]')) return irPara("inicio");
    const passo = e.target.closest("[data-mes]")?.dataset.mes;
    if (passo) {
      const d = new Date(ano, mes - 1 + Number(passo), 1);
      mesVisto = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return mostrarGastos(raiz, irPara);
    }
    const apagar = e.target.closest("[data-apagar]")?.dataset.apagar;
    if (apagar) {
      // 1º toque arma, 2º toque (em até 3 s) apaga — sem janela de confirmação.
      const botao = e.target.closest("[data-apagar]");
      if (botao.dataset.armado !== "1") {
        botao.dataset.armado = "1";
        botao.textContent = "Apagar?";
        setTimeout(() => { botao.dataset.armado = ""; botao.textContent = "×"; }, 3000);
        return;
      }
      salvarEstado(removerLancamento({ estado, id: apagar }));
      mostrarGastos(raiz, irPara);
    }
  };
}

/** Uma linha da lista (também usada na tela inicial, em "Hoje"). */
export function itemHtml(l, cartoes) {
  const titulo = l.tipo === "entrada" ? "Entrada" : l.categoria;
  const detalhe = [
    l.descricao,
    l.tipo === "entrada" ? null : l.forma === "credito"
      ? `${cartoes.get(l.cartaoId) ?? "crédito"}${l.parcelas?.length > 1 ? ` · ${l.parcelas.length}x` : ""} · fatura ${diaCurto.format(lerChave(l.parcelas[0].fatura))}`
      : "débito/pix",
  ].filter(Boolean).join(" · ");
  return `
  <li class="${l.tipo}">
    <span class="nome">${esc(titulo)}<small>${esc(detalhe)}</small></span>
    <strong>${l.tipo === "entrada" ? "+ " : ""}${reais(l.valor)}</strong>
    <button type="button" class="apagar" data-apagar="${esc(l.id)}" aria-label="Apagar lançamento">×</button>
  </li>`;
}

export function irParaMesAtual() {
  mesVisto = null;
}
