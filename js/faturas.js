// faturas.js — aba "Faturas": todas as faturas, mês a mês, pelo vencimento.
// Cada uma mostra o total, quando fecha, as compras (com a parcela: 2/3) e a parte
// "de antes do app", que dá para digitar em qualquer mês (as parcelas que você já
// sabia, como na planilha). Também dá para marcar a fatura como paga daqui.

import { carregar, salvarEstado } from "./armazenamento.js";
import { listarFaturas, vencimentoNoMes } from "./projecao.js";
import { definirAnterior, marcarPago, desmarcarPago } from "./acoes.js";
import { hoje, chave, lerChave } from "./datas.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { esc, $, opcoes, diaCurto } from "./ui.js";

const nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const SITUACAO = { paga: "paga", aberta: "aberta", fechada: "fechada", atrasada: "atrasada" };

let abertas = new Set();  // faturas expandidas (cartao:venc)
let perguntando = null;   // fatura que está perguntando "tirar do saldo?"
let verPagas = false;

export function mostrarFaturas(raiz) {
  const { config, estado } = carregar();
  const h = hoje();
  const todas = listarFaturas({ config, estado, hoje: h });
  const mesAtual = chave(h).slice(0, 7);
  // Meses antigos com tudo pago ficam escondidos atrás de "ver faturas pagas".
  const visiveis = todas.filter((f) => verPagas || f.situacao !== "paga" || f.venc.slice(0, 7) >= mesAtual);
  const escondidas = todas.length - visiveis.length;

  const porMes = new Map();
  for (const f of visiveis) {
    const m = f.venc.slice(0, 7);
    (porMes.get(m) ?? porMes.set(m, []).get(m)).push(f);
  }
  const aPagar = todas.filter((f) => f.situacao !== "paga").reduce((s, f) => s + f.total, 0);
  const temCartao = (config.cartoes ?? []).length > 0;

  raiz.innerHTML = `
    <header class="topo"><h1 class="titulo-tela">Faturas</h1>
      <p class="apagado pequeno">Organizadas pelo mês do vencimento. Toque numa fatura para ver as compras.</p></header>

    ${!temCartao ? '<p class="bloco apagado">Nenhum cartão cadastrado. Cadastre em Ajustes → Cartões.</p>' : `
    <section class="bloco">
      <div class="linha-bloco"><span>Tudo que ainda falta pagar</span><strong>${reais(aPagar)}</strong></div>
    </section>`}

    ${[...porMes].map(([m, faturas]) => {
      const [a, mm] = m.split("-").map(Number);
      const total = faturas.reduce((s, f) => s + f.total, 0);
      return `
    <section class="bloco">
      <div class="linha-topo"><h2 class="nome-mes">${nomeMes.format(new Date(a, mm - 1, 1))}</h2><strong>${reais(total)}</strong></div>
      <ul class="faturas">${faturas.map((f) => faturaHtml(f)).join("")}</ul>
    </section>`;
    }).join("")}

    ${temCartao && porMes.size === 0 ? '<p class="bloco apagado pequeno">Nenhuma fatura ainda. Compras no crédito aparecem aqui sozinhas.</p>' : ""}
    ${escondidas ? `<button type="button" class="link" data-acao="ver-pagas">ver ${escondidas} fatura${escondidas > 1 ? "s" : ""} paga${escondidas > 1 ? "s" : ""} de meses anteriores</button>` : ""}
    ${verPagas ? '<button type="button" class="link" data-acao="ver-pagas">esconder faturas pagas antigas</button>' : ""}

    ${temCartao ? `
    <section class="bloco">
      <h2>Parcela de antes do app</h2>
      <p class="ajuda">Já sabe quanto vem numa fatura futura por causa de compras antigas (ex.: parcela 3 de 6)? Coloque aqui. Ela entra nas faturas e na aba Futuro.</p>
      <form class="form" data-form="nova-parcela">
        <label>Cartão<select name="cartao">${opcoes(Object.fromEntries(config.cartoes.map((c) => [c.id, c.nome])))}</select></label>
        <label>Mês do vencimento<input name="mes" type="month" value="${mesAtual}"></label>
        <label>Valor de antes do app nessa fatura<input name="valor" inputmode="decimal" placeholder="0,00"></label>
        <button class="primario">Salvar</button>
      </form>
    </section>` : ""}`;

  function faturaHtml(f) {
    const k = `${f.cartao.id}:${f.venc}`;
    const aberta = abertas.has(k);
    return `
      <li class="fatura" data-situacao="${f.situacao}">
        <button type="button" class="cabeca" data-abrir="${esc(k)}" aria-expanded="${aberta}">
          <span class="nome">${esc(f.cartao.nome)}
            <small>vence ${diaCurto.format(f.data)} · ${f.situacao === "aberta" ? `fecha ${diaCurto.format(f.fecha)}` : f.situacao === "paga" ? `paga em ${diaCurto.format(lerChave(f.pago.em))}` : f.situacao === "fechada" ? `fechou ${diaCurto.format(f.fecha)}` : "venceu!"}</small></span>
          <span class="selo">${SITUACAO[f.situacao]}</span>
          <strong>${reais(f.total)}</strong>
        </button>
        ${aberta ? detalheHtml(f, k) : ""}
      </li>`;
  }

  function detalheHtml(f, k) {
    const paga = f.situacao === "paga";
    return `
        <div class="detalhe">
          ${f.compras.length ? `<ul class="lancamentos">${f.compras.map((c) => `
            <li><span class="nome">${esc(c.nome)}<small>${diaCurto.format(lerChave(c.data))}${c.de > 1 ? ` · parcela ${c.parcela}/${c.de}` : ""}</small></span>
              <strong>${reais(c.valor)}</strong></li>`).join("")}</ul>`
            : '<p class="apagado pequeno">Nenhuma compra lançada no app nesta fatura.</p>'}
          <div class="linha-bloco"><span>Compras no app</span><strong>${reais(f.doApp)}</strong></div>
          <div class="linha-bloco"><span>De antes do app</span><strong>${reais(f.anterior)}</strong></div>
          ${paga ? "" : `
          <form class="inline" data-form="anterior:${esc(k)}">
            <input name="valor" inputmode="decimal" value="${paraCampo(f.anterior)}" aria-label="Valor de antes do app">
            <button class="secundario">Mudar</button>
          </form>`}
          ${paga ? `<button type="button" class="link pequeno" data-desfazer="${esc(k)}">desfazer "paga"</button>`
            : perguntando === k ? `
          <div class="pergunta">
            <p>Tirar <strong>${reais(f.total)}</strong> do saldo agora?</p>
            <div class="botoes">
              <button type="button" class="primario" data-pagar="sim" data-k="${esc(k)}">Sim, paguei agora</button>
              <button type="button" class="secundario" data-pagar="nao" data-k="${esc(k)}">Não, o saldo já está certo</button>
            </div>
            <button type="button" class="link pequeno" data-pagar="cancelar">cancelar</button>
          </div>` : `<button type="button" class="primario" data-paguei="${esc(k)}">Paguei esta fatura</button>`}
        </div>`;
  }

  // ---------- interações ----------
  const achar = (k) => todas.find((f) => `${f.cartao.id}:${f.venc}` === k);
  const item = (f) => ({ id: `fatura:${f.cartao.id}:${f.venc}`, tipo: "fatura", cartaoId: f.cartao.id, venc: f.venc, valor: f.total, total: f.total });
  const gravar = (est) => { salvarEstado(est); mostrarFaturas(raiz); };

  raiz.onclick = (e) => {
    const el = (sel) => e.target.closest(sel);
    let b;
    if (el('[data-acao="ver-pagas"]')) { verPagas = !verPagas; return mostrarFaturas(raiz); }
    if ((b = el("[data-abrir]"))) {
      const k = b.dataset.abrir;
      abertas.has(k) ? abertas.delete(k) : abertas.add(k);
      return mostrarFaturas(raiz);
    }
    if ((b = el("[data-paguei]"))) { perguntando = b.dataset.paguei; return mostrarFaturas(raiz); }
    if ((b = el("[data-pagar]"))) {
      const resposta = b.dataset.pagar;
      perguntando = null;
      if (resposta === "cancelar") return mostrarFaturas(raiz);
      const f = achar(b.dataset.k);
      return gravar(marcarPago({ config, estado, item: item(f), hoje: h, descontar: resposta === "sim" }).estado);
    }
    if ((b = el("[data-desfazer]"))) {
      const f = achar(b.dataset.desfazer);
      return gravar(desmarcarPago({ config, estado, item: item(f), hoje: h }).estado);
    }
  };

  raiz.onsubmit = (e) => {
    e.preventDefault();
    const form = e.target.dataset.form;
    if (form.startsWith("anterior:")) {
      const f = achar(form.slice("anterior:".length));
      const v = paraCentavos($("input", e.target).value);
      if (f && v != null && v >= 0) gravar(definirAnterior({ estado, cartaoId: f.cartao.id, venc: f.venc, valor: v }));
    }
    if (form === "nova-parcela") {
      const cartao = config.cartoes.find((c) => c.id === e.target.cartao.value);
      const mes = e.target.mes.value;
      const v = paraCentavos(e.target.valor.value);
      if (!cartao || !mes || v == null || v < 0) return;
      const venc = vencimentoNoMes(cartao, mes);
      if (estado.pagos[`fatura:${cartao.id}:${venc}`]) return; // fatura já paga: não mexe
      abertas.add(`${cartao.id}:${venc}`);
      gravar(definirAnterior({ estado, cartaoId: cartao.id, venc, valor: v }));
    }
  };
}
