// contas.js — aba "Contas": tudo que tem para pagar, separado pelo dinheiro que paga
// (o período de cada pagamento). Marca como pago aqui.

import { carregar, salvarEstado } from "./armazenamento.js";
import { hoje } from "./datas.js";
import { podeGastar, itensAPagar, agruparPorPagamento } from "./projecao.js";
import { gastoDoDia } from "./lancamentos.js";
import { desmarcarPago } from "./acoes.js";
import { reais } from "./dinheiro.js";
import { esc, diaCurto, seletorPagar } from "./ui.js";
import { perguntaHtml, responder } from "./pagar.js";
import { icone } from "./icones.js";
import { baixarIcs } from "./calendario.js";
import { numero, pegarFoco, destacar } from "./movimento.js";

let perguntando = null; // id do item que está perguntando "tirar do saldo?"
let recem = null;       // acabou de marcar: entra com movimento
let abertos = null;     // grupos abertos (chave = data do pagamento); começa só com o 1º

export function mostrarContas(raiz) {
  const { config, estado } = carregar();
  const h = hoje();
  const acabou = recem;
  recem = null;
  const r = podeGastar({ config, estado, hoje: h, gastoHoje: gastoDoDia({ config, estado, hoje: h }) });
  if (!r) {
    raiz.innerHTML = `${seletorPagar("contas")}<p class="apagado">Cadastre os pagamentos em Ajustes.</p>`;
    return;
  }
  const itens = itensAPagar({ config, estado, hoje: h, ate: r.horizonte });
  const grupos = agruparPorPagamento({ config, hoje: h, ate: r.horizonte, itens });
  const falta = itens.filter((i) => !i.pago).reduce((s, i) => s + (i.total ?? i.valor), 0);
  const chaveG = (g) => String(g.pagamento.data.getTime());
  const normais = grupos.filter((g) => !g.atrasadas);
  if (!abertos) abertos = new Set(normais.length ? [chaveG(normais[0])] : []);
  // veio de outra tela para um item: abre o grupo dele
  const foco = pegarFoco("item");
  const doFoco = foco && normais.find((g) => g.itens.some((c) => c.id === foco.id));
  if (doFoco) abertos.add(chaveG(doFoco));

  const linha = (c) => {
    const i = itens.indexOf(c);
    const v = c.total ?? c.valor;
    return `
        <li data-id="${esc(c.id)}" class="${c.pago ? "pago" : c.atrasado ? "atrasado" : ""}${c.id === acabou ? " recem" : ""}">
          <label><input type="checkbox" data-item="${i}"${c.pago ? " checked" : ""}>
            <span class="nome"><span>${c.tipo === "fatura" ? icone("cartao") : ""}${esc(c.nome)}</span></span>
            <small>${["reserva", "investir", "objetivo"].includes(c.tipo) ? "" : `${c.atrasado ? "venceu " : ""}${diaCurto.format(c.original ?? c.data)}`}</small>
            <strong>${reais(v)}</strong></label>
          ${perguntando === c.id ? perguntaHtml(c, i) : ""}
        </li>`;
  };

  /** Um grupo de contas (o que sai de um pagamento). Dentro da lista vira um subtítulo que
   *  abre e fecha; fechado, mostra só o total que falta. */
  const totalHtml = (g) => g.itens.length === 1 && g.falta ? "" :
    `<strong class="${g.falta ? "" : "positivo"}">${g.falta ? `falta ${numero(`grupo:${g.atrasadas ? "atrasadas" : g.pagamento.data.getTime()}`, g.falta)}` : "tudo pago"}</strong>`;
  const lista = (g) => `<ul class="compromissos">${[...g.itens].sort((a, b) => a.pago - b.pago).map(linha).join("")}</ul>`;
  const grupoHtml = (g, sub = false) => {
    if (!sub) return `
    <section class="bloco grupo-atrasado"><div class="linha-topo">
        <h2>${icone("alerta")} Atrasadas</h2>${totalHtml(g)}
      </div>${lista(g)}</section>`;
    const aberto = abertos.has(chaveG(g));
    return `
    <button type="button" class="sub sub-botao" data-grupo="${chaveG(g)}" aria-expanded="${aberto}">
        <h2>${esc(g.pagamento.regra.nome)} <small>${diaCurto.format(g.pagamento.data)}</small></h2>
        ${aberto ? totalHtml(g) : `<strong class="${g.falta ? "" : "positivo"}">${g.falta ? reais(g.falta) : "tudo pago"}</strong>`}
    </button>
    ${aberto ? lista(g) : ""}`;
  };

  raiz.innerHTML = `
    ${seletorPagar("contas")}

    <div class="resumo-topo"><span>Falta pagar até ${diaCurto.format(r.horizonte)}</span><strong>${numero("contas-falta", falta)}</strong></div>

    ${grupos.filter((g) => g.atrasadas).map((g) => grupoHtml(g)).join("")}
    ${grupos.some((g) => !g.atrasadas) ? `
    <section class="bloco lista">${grupos.filter((g) => !g.atrasadas).map((g) => grupoHtml(g, true)).join("")}
    </section>` : ""}

    ${grupos.length ? "" : '<p class="bloco apagado pequeno">Nenhuma conta cadastrada. Cadastre em Ajustes → Contas fixas.</p>'}
    ${(config.contasFixas ?? []).length || (config.cartoes ?? []).length
      ? `<button type="button" class="link pequeno lembretes" data-calendario>${icone("sino")} Lembretes no calendário</button>` : ""}`;

  if (foco) destacar(raiz.querySelector(`[data-id="${CSS.escape(foco.id)}"]`));

  // ---------- interações ----------
  const gravar = (novo) => { salvarEstado(novo.estado); mostrarContas(raiz); };

  raiz.onchange = (e) => {
    const i = e.target.dataset.item;
    if (i === undefined) return;
    const item = itens[Number(i)];
    if (e.target.checked) { perguntando = item.id; return mostrarContas(raiz); }
    gravar(desmarcarPago({ config, estado, item, hoje: h }));
  };

  raiz.onclick = (e) => {
    if (e.target.closest("[data-calendario]")) return baixarIcs({ config, hoje: h });
    const grupo = e.target.closest("[data-grupo]")?.dataset.grupo;
    if (grupo) { abertos.has(grupo) ? abertos.delete(grupo) : abertos.add(grupo); return mostrarContas(raiz); }
    const b = e.target.closest("[data-pagar]");
    if (!b) return;
    const qual = perguntando;
    perguntando = null;
    const novo = responder({ botao: b, itens, config, estado, hoje: h });
    if (!novo) return mostrarContas(raiz);
    recem = qual;
    gravar(novo);
  };
}
