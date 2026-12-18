// futuro.js — aba "Futuro": o extrato do futuro, como a planilha.
// Mês a mês até dezembro do ano que vem: quanto entra, quanto sai, o gasto do dia a
// dia e com quanto você termina. Tocando num mês, aparece dia a dia com o saldo.

import { carregar, salvarConfig } from "./armazenamento.js";
import { projetar, mediaDiaria, fimDoAnoQueVem, limiteSeguro, podeGastar } from "./projecao.js";
import { hoje, chave, lerChave } from "./datas.js";
import { numero, barra, focar, pegarFoco, destacar } from "./movimento.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { esc, diaCurto } from "./ui.js";
import { graficoSaldo } from "./grafico.js";
import { icone } from "./icones.js";

const nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const mesCurto = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit" });

/** Cada objetivo: barra de quanto já tem e quanto falta por mês até o prazo. */
function objetivosHtml(config, estado, h) {
  const lista = config.objetivos ?? [];
  if (!lista.length) return "";
  return `
    <section class="bloco">
      <h2>Objetivos</h2>
      <ul class="objetivos">${lista.map((o) => {
        const tem = estado.objetivos?.[o.id] ?? 0;
        const [a, m] = o.prazo.split("-").map(Number);
        const meses = Math.max(1, (a - h.getFullYear()) * 12 + m - (h.getMonth() + 1) + 1);
        const falta = Math.max(0, o.alvo - tem);
        const pct = Math.min(100, Math.round((tem / o.alvo) * 100));
        const prazo = mesCurto.format(new Date(a, m - 1, 1)).replace(". de ", "/").replace(" de ", "/");
        return `
        <li>
          <div class="linha-bloco"><span>${esc(o.nome)}</span><strong>${reais(tem)} <small>de ${reais(o.alvo)}</small></strong></div>
          <div class="barra" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">${barra(`obj:${o.id}`, pct)}</div>
          <small class="apagado">${falta ? `${reais(Math.ceil(falta / meses / 100) * 100)}/mês até ${prazo}` : "completo ✓"}</small>
        </li>`;
      }).join("")}</ul>
    </section>`;
}
const dataLonga = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
let mesAberto = null; // "2027-3"
let pontoVisto = null; // mês tocado no gráfico
let abrindo = false;   // o mês acabou de ser aberto (abre com movimento)

export function mostrarFuturo(raiz) {
  const { config, estado } = carregar();
  const h = hoje();
  // Veio do "dia mais apertado": abre o mês desse dia.
  const foco = pegarFoco("dia");
  if (foco) { const d = lerChave(foco.data); mesAberto = `${d.getFullYear()}-${d.getMonth() + 1}`; }
  const abrindoAgora = abrindo || Boolean(foco);
  abrindo = false;
  const media = mediaDiaria({ estado, hoje: h });
  // Gasto do dia a dia na projeção: o que a pessoa escolheu; senão a média (com 7+ dias
  // de uso). Sem nenhum dos dois fica 0 — mas ESCRITO no cartão, para o número grande
  // nunca parecer dinheiro que vai sobrar de verdade.
  // 0 não conta como escolha: projetar sem gasto nenhum mostra um dinheiro que não vai sobrar.
  // Sem escolha nem média: usa o "pode gastar por dia" de hoje.
  const escolhido = config.projecao?.gastoDiario || null;
  const porDiaHoje = media > 0 || escolhido ? 0 : Math.max(0, podeGastar({ config, estado, hoje: h })?.porDia ?? 0);
  const gastoDiario = escolhido ?? (media > 0 ? media : porDiaHoje);
  const origem = escolhido ? "" : media > 0 ? "sua média" : porDiaHoje > 0 ? "o seu por dia de hoje" : "";
  const ate = fimDoAnoQueVem(h);
  const seguro = limiteSeguro({ config, estado, hoje: h, ate });
  const r = projetar({ config, estado, hoje: h, ate, gastoDiario });
  const cor = (v) => (v < 0 ? "negativo" : "");

  raiz.innerHTML = `
    <header class="topo"><h1 class="titulo-tela">Futuro</h1></header>

    <section class="cartao" data-estado="${r.saldoFinal < 0 ? "vermelho" : "ok"}">
      <p class="rotulo">Em ${dataLonga.format(ate)} você teria</p>
      <p class="valor">${numero("futuro-final", r.saldoFinal)}</p>
      <p class="proximo">${gastoDiario ? `gastando ${reais(gastoDiario)} por dia${origem ? ` <small>(${origem})</small>` : ""}` : "sem contar o gasto do dia a dia"}</p>
      ${r.menor < 0 ? "" : `<p class="proximo">Menor saldo: ${reais(r.menor)} em ${diaCurto.format(r.menorDia)}</p>`}
    </section>

    ${r.menor < 0 ? `
    <section class="bloco atencao">
      <ul class="avisos"><li class="urgente"><button type="button" class="ir aviso-linha" data-ir-dia="${chave(r.menorDia)}">
        ${icone("alerta")}<span class="nome">Falta dinheiro em ${diaCurto.format(r.menorDia)}<small>toque para ver o que cai nesse dia</small></span>
        <span>${reais(r.menor)}</span></button></li></ul>
    </section>` : ""}

    <section class="bloco">
      ${graficoSaldo(r.meses.map((m) => ({ rotulo: new Date(m.ano, m.mes - 1, 1), valor: m.saldoFim })),
        Math.min(pontoVisto ?? r.meses.length - 1, r.meses.length - 1))}
    </section>

    <section class="bloco">
      <h2>Simular gasto por dia</h2>
      <p class="pequeno apagado">${seguro > 0 ? `Para não ficar no vermelho até ${dataLonga.format(ate)}: até <strong>${reais(seguro)}</strong> por dia.` : `Mesmo gastando zero, falta dinheiro em ${diaCurto.format(r.menorDia)}: as contas desse dia chegam antes do dinheiro.`}</p>
      <form class="inline" data-form="diario">
        <input name="valor" inputmode="decimal" value="${paraCampo(gastoDiario)}" aria-label="Gasto por dia">
        <button class="secundario">Usar</button>
      </form>
      ${media > 0 && media !== gastoDiario ? `<button type="button" class="link pequeno" data-media="${media}">usar minha média: ${reais(media)}</button>` : ""}
    </section>

    ${objetivosHtml(config, estado, h)}

    <section class="bloco">
      <h2>Mês a mês</h2>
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

`;

  function mesHtml(m) {
    return `
          <div class="detalhe${abrindoAgora ? " abrindo" : ""}">
            <div class="linha-bloco"><span>Começa com</span><strong class="${cor(m.saldoInicio)}">${reais(m.saldoInicio)}</strong></div>
            <div class="linha-bloco"><span>Entradas</span><strong class="positivo">+ ${reais(m.entradas)}</strong></div>
            <div class="linha-bloco"><span>Saídas</span><strong>− ${reais(m.saidas)}</strong></div>
            ${m.diaADia ? `<div class="linha-bloco"><span>Dia a dia (${reais(gastoDiario)}/dia)</span><strong>− ${reais(m.diaADia)}</strong></div>` : ""}
            <div class="linha-bloco"><span>Termina com</span><strong class="${cor(m.saldoFim)}">${reais(m.saldoFim)}</strong></div>
            ${m.eventos.length ? `
            <table class="extrato">
              <thead><tr><th>Dia</th><th>O quê</th><th>Valor</th><th>Saldo</th></tr></thead>
              <tbody>${m.eventos.map((ev) => `
                <tr data-dia="${chave(ev.data)}"${ev.id && ev.tipo !== "entrada" ? ` data-tipo="${ev.tipo}" data-id="${esc(ev.id)}"${ev.tipo === "fatura" ? ` data-k="${esc(`${ev.cartaoId}:${ev.venc}`)}"` : ""}` : ""}>
                  <td>${diaCurto.format(ev.data)}</td>
                  <td>${esc(ev.nome)}${ev.aConfirmar ? " <small>(confirmar)</small>" : ev.atrasado ? " <small>(atrasada)</small>" : ""}</td>
                  <td class="${ev.valor >= 0 ? "positivo" : ""}">${ev.valor >= 0 ? "+" : "−"} ${reais(Math.abs(ev.valor))}</td>
                  <td class="${cor(ev.saldoDepois)}">${reais(ev.saldoDepois)}</td>
                </tr>`).join("")}</tbody>
            </table>
`
            : '<p class="apagado pequeno">Nada combinado neste mês.</p>'}
          </div>`;
  }

  if (foco) {
    // a linha do dia (ou a última antes dele, se nesse dia não acontece nada)
    const linhas = [...raiz.querySelectorAll("tr[data-dia]")].filter((t) => t.dataset.dia <= foco.data);
    destacar(linhas.at(-1) ?? raiz.querySelector(`[data-mes="${mesAberto}"]`));
  }

  const salvarDiario = (v) => {
    const novo = structuredClone(config);
    novo.projecao = { ...(novo.projecao ?? {}), gastoDiario: v };
    salvarConfig(novo);
    mostrarFuturo(raiz);
  };

  raiz.onclick = (e) => {
    const dia = e.target.closest("[data-ir-dia]")?.dataset.irDia;
    if (dia) { focar({ tipo: "dia", data: dia }); return mostrarFuturo(raiz); }
    const ponto = e.target.closest("[data-ponto]")?.dataset.ponto;
    if (ponto !== undefined) { pontoVisto = Number(ponto); return mostrarFuturo(raiz); }
    const ev = e.target.closest("tr[data-tipo]");
    if (ev) {
      // tocar numa conta ou fatura do extrato abre ela na aba Pagar
      if (ev.dataset.tipo === "fatura") { focar({ tipo: "fatura", k: ev.dataset.k }); location.hash = "#faturas"; }
      else { focar({ tipo: "item", id: ev.dataset.id }); location.hash = "#contas"; }
      return;
    }
    const mes = e.target.closest("[data-mes]")?.dataset.mes;
    if (mes) { mesAberto = mesAberto === mes ? null : mes; abrindo = Boolean(mesAberto); return mostrarFuturo(raiz); }
    const m = e.target.closest("[data-media]")?.dataset.media;
    if (m) salvarDiario(Number(m));
  };
  raiz.onsubmit = (e) => {
    e.preventDefault();
    const v = paraCentavos(e.target.valor.value);
    if (v != null && v >= 0) salvarDiario(v);
  };
}
