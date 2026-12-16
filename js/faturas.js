// faturas.js — aba "Faturas": todas as faturas, mês a mês, pelo vencimento.
// Cada uma mostra o total, quando fecha, as compras (com a parcela: 2/3) e a parte
// "de antes do app", que dá para digitar em qualquer mês (as parcelas que você já
// sabia, como na planilha). Também dá para marcar a fatura como paga daqui.

import { carregar, salvarEstado } from "./armazenamento.js";
import { listarFaturas, vencimentoNoMes } from "./projecao.js";
import { comprometido } from "./resumo.js";
import { definirAnterior, somarAnterior, marcarPago, desmarcarPago } from "./acoes.js";
import { hoje, chave, lerChave } from "./datas.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { esc, $, opcoes, diaCurto, seletorPagar } from "./ui.js";
import { numero, barra, pegarFoco, destacar } from "./movimento.js";
import { editar } from "./lancar.js";

const nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const SITUACAO = { paga: "paga", aberta: "aberta", fechada: "fechada", atrasada: "atrasada" };

let abertas = new Set();  // faturas expandidas (cartao:venc)
let perguntando = null;   // fatura que está perguntando "tirar do saldo?"
let verPagas = false;
let novaAberta = false;   // formulário "+ parcela de compra antiga"
let abrindo = null;       // a que acabou de ser aberta (abre com movimento)

export function mostrarFaturas(raiz) {
  const { config, estado } = carregar();
  const h = hoje();
  const foco = pegarFoco("fatura"); // veio de outra tela: abre essa fatura
  if (foco) abertas.add(foco.k);
  const abrindoAgora = abrindo ?? foco?.k;
  abrindo = null;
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
  const preso = comprometido({ config, estado, hoje: h });
  const maiorPreso = Math.max(1, ...preso.map((p) => p.valor));
  const mesCurto = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit" });

  raiz.innerHTML = `
    ${seletorPagar("faturas")}

    ${!temCartao ? '<p class="bloco apagado">Nenhum cartão cadastrado. Cadastre em Ajustes → Cartões.</p>' : `
    <div class="resumo-topo"><span>Falta pagar</span><strong>${numero("faturas-falta", aPagar)}</strong></div>`}

    ${preso.length ? `
    <section class="bloco">
      <h2>Já comprometido</h2>
      <ul class="comprometido">${preso.slice(0, 6).map((p) => {
        const [a, mm] = p.anoMes.split("-").map(Number);
        return `
        <li><span>${mesCurto.format(new Date(a, mm - 1, 1)).replace(". de ", "/").replace(" de ", "/")}</span>
          <div class="progresso">${barra(`preso:${p.anoMes}`, (p.valor / maiorPreso) * 100)}</div>
          <strong>${reais(p.valor)}</strong></li>`;
      }).join("")}</ul>
      ${preso.length > 6 ? `<p class="pequeno apagado">e mais ${preso.length - 6} ${preso.length - 6 === 1 ? "mês" : "meses"}, até ${mesCurto.format(new Date(...preso.at(-1).anoMes.split("-").map((n, i) => Number(n) - i), 1)).replace(". de ", "/").replace(" de ", "/")}</p>` : ""}
    </section>` : ""}

    ${porMes.size ? `
    <section class="bloco lista">${[...porMes].map(([m, faturas]) => {
      const [a, mm] = m.split("-").map(Number);
      const total = faturas.reduce((s, f) => s + f.total, 0);
      return `
      <div class="sub"><h2 class="nome-mes">${nomeMes.format(new Date(a, mm - 1, 1))}</h2>${faturas.length > 1 ? `<strong>${reais(total)}</strong>` : ""}</div>
      <ul class="faturas">${faturas.map((f) => faturaHtml(f)).join("")}</ul>`;
    }).join("")}
    </section>` : ""}

    ${temCartao && porMes.size === 0 ? '<p class="bloco apagado pequeno">Nenhuma fatura ainda. Compras no crédito aparecem aqui sozinhas.</p>' : ""}
    ${escondidas ? `<button type="button" class="link" data-acao="ver-pagas">ver ${escondidas} fatura${escondidas > 1 ? "s" : ""} paga${escondidas > 1 ? "s" : ""} de meses anteriores</button>` : ""}
    ${verPagas ? '<button type="button" class="link" data-acao="ver-pagas">esconder faturas pagas antigas</button>' : ""}

    ${temCartao ? `
    <button type="button" class="link" data-acao="nova">${novaAberta ? "fechar" : "+ parcela de compra antiga"}</button>
    ${novaAberta ? `
    <section class="bloco">
      <form class="form" data-form="nova-parcela">
        <label>Cartão<select name="cartao">${opcoes(Object.fromEntries(config.cartoes.map((c) => [c.id, c.nome])))}</select></label>
        <label>Vence em (1º mês)<input name="mes" type="month" value="${mesAtual}"></label>
        <label>Valor da parcela<input name="valor" inputmode="decimal" placeholder="0,00"></label>
        <label>Repete por<select name="meses">${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}">${i === 0 ? "só esse mês" : `${i + 1} meses`}</option>`).join("")}</select></label>
        <button class="primario">Salvar</button>
      </form>
    </section>` : ""}` : ""}`;

  function faturaHtml(f) {
    const k = `${f.cartao.id}:${f.venc}`;
    const aberta = abertas.has(k);
    return `
      <li class="fatura" data-situacao="${f.situacao}" data-k="${esc(k)}">
        <button type="button" class="cabeca" data-abrir="${esc(k)}" aria-expanded="${aberta}">
          <span class="nome">${esc(f.cartao.nome)}
            <small>vence ${diaCurto.format(f.data)} · ${f.situacao === "aberta" ? `fecha ${diaCurto.format(f.fecha)}` : f.situacao === "paga" ? `paga em ${diaCurto.format(lerChave(f.pago.em))}` : f.situacao === "fechada" ? `fechou ${diaCurto.format(f.fecha)}` : "venceu!"}${f.jaPago ? ` · já pagou ${reais(f.jaPago)}` : ""}</small></span>
          <span class="selo">${SITUACAO[f.situacao]}</span>
          <strong>${numero(`fatura:${k}`, f.total)}</strong>
        </button>
        ${aberta ? detalheHtml(f, k) : ""}
      </li>`;
  }

  function detalheHtml(f, k) {
    const paga = f.situacao === "paga";
    return `
        <div class="detalhe${k === abrindoAgora ? " abrindo" : ""}">
          ${f.compras.length ? `<ul class="lancamentos">${f.compras.map((c) => `
            <li><button type="button" class="nome editar" data-editar="${esc(c.id)}">${esc(c.nome)}<small>${diaCurto.format(lerChave(c.data))}${c.de > 1 ? ` · parcela ${c.parcela}/${c.de}` : ""}${c.de > 1 && c.parcela === c.de ? ' <span class="selo ultima">última</span>' : ""}</small></button>
              <strong>${reais(c.valor)}</strong></li>`).join("")}</ul>`
            : ""}
          ${f.anterior ? `<div class="linha-bloco"><span>Compras antigas</span><strong>${reais(f.anterior)}</strong></div>` : ""}
          ${paga ? "" : `
          <form class="inline" data-form="anterior:${esc(k)}">
            <input name="valor" inputmode="decimal" value="${paraCampo(f.anterior)}" aria-label="Valor de compras antigas">
            <button class="secundario">Mudar antigas</button>
          </form>`}
          ${paga ? `<button type="button" class="link pequeno" data-desfazer="${esc(k)}">desfazer "paga"</button>`
            : perguntando === k ? `
          <div class="pergunta">
            <label>Valor pago<input name="valorPago" inputmode="decimal" value="${paraCampo(f.total)}"></label>
            <p>Tirar do saldo agora?</p>
            <div class="botoes">
              <button type="button" class="primario" data-pagar="sim" data-k="${esc(k)}">Sim, paguei agora</button>
              <button type="button" class="secundario" data-pagar="nao" data-k="${esc(k)}">Não, o saldo já está certo</button>
            </div>
            <button type="button" class="link pequeno" data-pagar="cancelar">cancelar</button>
          </div>` : `<button type="button" class="primario" data-paguei="${esc(k)}">Paguei esta fatura</button>`}
        </div>`;
  }

  if (foco) destacar(raiz.querySelector(`[data-k="${CSS.escape(foco.k)}"]`));

  // ---------- interações ----------
  const achar = (k) => todas.find((f) => `${f.cartao.id}:${f.venc}` === k);
  const item = (f) => ({ id: `fatura:${f.cartao.id}:${f.venc}`, tipo: "fatura", cartaoId: f.cartao.id, venc: f.venc, valor: f.total, total: f.total });
  const gravar = (est) => { salvarEstado(est); mostrarFaturas(raiz); };

  raiz.onclick = (e) => {
    const el = (sel) => e.target.closest(sel);
    let b;
    if (el('[data-acao="nova"]')) { novaAberta = !novaAberta; return mostrarFaturas(raiz); }
    if ((b = el("[data-editar]"))) { editar(b.dataset.editar, "faturas"); location.hash = "#lancar"; return; }
    if (el('[data-acao="ver-pagas"]')) { verPagas = !verPagas; return mostrarFaturas(raiz); }
    if ((b = el("[data-abrir]"))) {
      const k = b.dataset.abrir;
      if (abertas.has(k)) abertas.delete(k);
      else { abertas.add(k); abrindo = k; }
      return mostrarFaturas(raiz);
    }
    if ((b = el("[data-paguei]"))) { perguntando = b.dataset.paguei; return mostrarFaturas(raiz); }
    if ((b = el("[data-pagar]"))) {
      const resposta = b.dataset.pagar;
      perguntando = null;
      if (resposta === "cancelar") return mostrarFaturas(raiz);
      const f = achar(b.dataset.k);
      const pago = paraCentavos(b.closest(".pergunta").querySelector('[name="valorPago"]').value) ?? f.total;
      return gravar(marcarPago({ config, estado, item: { ...item(f), valor: pago, total: pago }, hoje: h, descontar: resposta === "sim" }).estado);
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
      // Uma parcela por mês, SOMANDO ao que já tem (pode haver várias compras antigas).
      let est = estado;
      const [ano, m1] = mes.split("-").map(Number);
      for (let i = 0; i < Number(e.target.meses.value); i++) {
        const d = new Date(ano, m1 - 1 + i, 1);
        const venc = vencimentoNoMes(cartao, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
        if (est.pagos[`fatura:${cartao.id}:${venc}`]) continue; // fatura já paga: não mexe
        est = somarAnterior({ estado: est, cartaoId: cartao.id, venc, valor: v });
      }
      novaAberta = false;
      gravar(est);
    }
  };
}
