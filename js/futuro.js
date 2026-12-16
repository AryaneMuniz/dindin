// futuro.js — aba "Futuro": o extrato do futuro, como a planilha.
// Mês a mês até dezembro do ano que vem: quanto entra, quanto sai, o gasto do dia a
// dia e com quanto você termina. Tocando num mês, aparece dia a dia com o saldo.

import { carregar, salvarConfig } from "./armazenamento.js";
import { projetar, mediaDiaria, fimDoAnoQueVem } from "./projecao.js";
import { hoje } from "./datas.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { esc, diaCurto } from "./ui.js";

const nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const dataLonga = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
let mesAberto = null; // "2027-3"

export function mostrarFuturo(raiz) {
  const { config, estado } = carregar();
  const h = hoje();
  const media = mediaDiaria({ estado, hoje: h });
  const gastoDiario = config.projecao?.gastoDiario ?? 0;
  const ate = fimDoAnoQueVem(h);
  const r = projetar({ config, estado, hoje: h, ate, gastoDiario });
  const cor = (v) => (v < 0 ? "negativo" : "");

  raiz.innerHTML = `
    <header class="topo"><h1 class="titulo-tela">Futuro</h1>
      <p class="apagado pequeno">Como na planilha: o saldo de hoje vai passando de mês em mês, com tudo que já está combinado.</p></header>

    <section class="cartao" data-estado="${r.saldoFinal < 0 ? "vermelho" : "ok"}">
      <p class="rotulo">Em ${dataLonga.format(ate)} você teria</p>
      <p class="valor">${reais(r.saldoFinal)}</p>
      <p class="proximo">${r.menor < 0
        ? `⚠️ O saldo fica negativo: o pior dia é ${dataLonga.format(r.menorDia)} (${reais(r.menor)}).`
        : `O menor saldo no caminho: ${reais(r.menor)} em ${dataLonga.format(r.menorDia)}.`}</p>
    </section>

    <section class="bloco">
      <h2>Gasto do dia a dia</h2>
      <p class="ajuda">Quanto você imagina gastar por dia além das contas (mercado, café, uber…). Ele sai todo dia a partir de amanhã.
        ${media > 0 ? `Sua média dos últimos 30 dias é <strong>${reais(media)}</strong> por dia.` : ""}</p>
      <form class="inline" data-form="diario">
        <input name="valor" inputmode="decimal" value="${paraCampo(gastoDiario)}" aria-label="Gasto por dia">
        <button class="secundario">Usar</button>
      </form>
      ${media > 0 && media !== gastoDiario ? `<button type="button" class="link pequeno" data-media="${media}">usar a minha média (${reais(media)})</button>` : ""}
    </section>

    <section class="bloco">
      <h2>Mês a mês</h2>
      <p class="pequeno apagado">Toque num mês para ver dia a dia.</p>
      <ul class="meses">
        ${r.meses.map((m) => {
          const k = `${m.ano}-${m.mes}`;
          const aberto = mesAberto === k;
          return `
        <li>
          <button type="button" class="cabeca" data-mes="${k}" aria-expanded="${aberto}">
            <span class="nome nome-mes">${nomeMes.format(new Date(m.ano, m.mes - 1, 1))}
              <small>+ ${reais(m.entradas)} · − ${reais(m.saidas + m.diaADia)}</small></span>
            <strong class="${cor(m.saldoFim)}">${reais(m.saldoFim)}</strong>
          </button>
          ${aberto ? mesHtml(m) : ""}
        </li>`;
        }).join("")}
      </ul>
    </section>

    <p class="periodo">Conta com: pagamentos, entradas programadas, contas fixas, faturas que ainda não foram pagas,
      guardar/investir e o gasto do dia a dia. Mudou algo? Ajuste em Ajustes ou em Faturas.</p>`;

  function mesHtml(m) {
    return `
          <div class="detalhe">
            <div class="linha-bloco"><span>Começa com</span><strong class="${cor(m.saldoInicio)}">${reais(m.saldoInicio)}</strong></div>
            <div class="linha-bloco"><span>Entradas</span><strong class="positivo">+ ${reais(m.entradas)}</strong></div>
            <div class="linha-bloco"><span>Contas, faturas, guardar</span><strong>− ${reais(m.saidas)}</strong></div>
            ${m.diaADia ? `<div class="linha-bloco"><span>Dia a dia (${reais(gastoDiario)}/dia)</span><strong>− ${reais(m.diaADia)}</strong></div>` : ""}
            <div class="linha-bloco"><span>Termina com</span><strong class="${cor(m.saldoFim)}">${reais(m.saldoFim)}</strong></div>
            ${m.eventos.length ? `
            <table class="extrato">
              <thead><tr><th>Dia</th><th>O quê</th><th>Valor</th><th>Saldo</th></tr></thead>
              <tbody>${m.eventos.map((ev) => `
                <tr>
                  <td>${diaCurto.format(ev.data)}</td>
                  <td>${esc(ev.nome)}${ev.aConfirmar ? " <small>(confirmar)</small>" : ev.atrasado ? " <small>(atrasada)</small>" : ""}</td>
                  <td class="${ev.valor >= 0 ? "positivo" : ""}">${ev.valor >= 0 ? "+" : "−"} ${reais(Math.abs(ev.valor))}</td>
                  <td class="${cor(ev.saldoDepois)}">${reais(ev.saldoDepois)}</td>
                </tr>`).join("")}</tbody>
            </table>
            ${m.diaADia ? '<p class="pequeno apagado">O saldo de cada linha já desconta o gasto do dia a dia até aquele dia.</p>' : ""}`
            : '<p class="apagado pequeno">Nada combinado neste mês.</p>'}
          </div>`;
  }

  const salvarDiario = (v) => {
    const novo = structuredClone(config);
    novo.projecao = { ...(novo.projecao ?? {}), gastoDiario: v };
    salvarConfig(novo);
    mostrarFuturo(raiz);
  };

  raiz.onclick = (e) => {
    const mes = e.target.closest("[data-mes]")?.dataset.mes;
    if (mes) { mesAberto = mesAberto === mes ? null : mes; return mostrarFuturo(raiz); }
    const m = e.target.closest("[data-media]")?.dataset.media;
    if (m) salvarDiario(Number(m));
  };
  raiz.onsubmit = (e) => {
    e.preventDefault();
    const v = paraCentavos(e.target.valor.value);
    if (v != null && v >= 0) salvarDiario(v);
  };
}
