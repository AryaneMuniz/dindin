// contas.js — aba "Contas": tudo que tem para pagar, separado pelo dinheiro que paga
// (o período de cada pagamento). Marca como pago aqui.

import { carregar, salvarEstado } from "./armazenamento.js";
import { hoje } from "./datas.js";
import { podeGastar, itensAPagar, agruparPorPagamento } from "./projecao.js";
import { gastoDoDia } from "./lancamentos.js";
import { marcarPago, desmarcarPago } from "./acoes.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { esc, diaCurto } from "./ui.js";
import { icone } from "./icones.js";

let perguntando = null; // id do item que está perguntando "tirar do saldo?"

export function mostrarContas(raiz) {
  const { config, estado } = carregar();
  const h = hoje();
  const r = podeGastar({ config, estado, hoje: h, gastoHoje: gastoDoDia({ config, estado, hoje: h }) });
  if (!r) {
    raiz.innerHTML = '<header class="topo"><h1 class="titulo-tela">Contas</h1></header><p class="apagado">Cadastre os pagamentos em Ajustes.</p>';
    return;
  }
  const itens = itensAPagar({ config, estado, hoje: h, ate: r.horizonte });
  const grupos = agruparPorPagamento({ config, hoje: h, ate: r.horizonte, itens });
  const falta = itens.filter((i) => !i.pago).reduce((s, i) => s + (i.total ?? i.valor), 0);

  const linha = (c) => {
    const i = itens.indexOf(c);
    const v = c.total ?? c.valor;
    return `
        <li class="${c.pago ? "pago" : c.atrasado ? "atrasado" : ""}">
          <label><input type="checkbox" data-item="${i}"${c.pago ? " checked" : ""}>
            <span class="nome"><span>${c.tipo === "fatura" ? icone("cartao") : ""}${esc(c.nome)}</span></span>
            <small>${c.tipo === "reserva" || c.tipo === "investir" ? "" : `${c.atrasado ? "venceu " : ""}${diaCurto.format(c.original ?? c.data)}`}</small>
            <strong>${reais(v)}</strong></label>
          ${perguntando === c.id ? `
          <div class="pergunta">
            <label>Valor pago<input name="valorPago" inputmode="decimal" value="${paraCampo(v)}"></label>
            <p>Tirar do saldo agora?</p>
            <div class="botoes">
              <button type="button" class="primario" data-pagar="sim" data-i="${i}">Sim, paguei agora</button>
              <button type="button" class="secundario" data-pagar="nao" data-i="${i}">Não, já saiu</button>
            </div>
            <button type="button" class="link pequeno" data-pagar="cancelar">cancelar</button>
          </div>` : ""}
        </li>`;
  };

  raiz.innerHTML = `
    <header class="topo"><h1 class="titulo-tela">Contas</h1></header>

    <section class="bloco">
      <div class="linha-bloco"><span>Falta pagar até ${diaCurto.format(r.horizonte)}</span><strong>${reais(falta)}</strong></div>
    </section>

    ${grupos.map((g) => `
    <section class="bloco${g.atrasadas ? " grupo-atrasado" : ""}">
      <div class="linha-topo">
        <h2>${g.atrasadas ? `${icone("alerta")} Atrasadas` : `${esc(g.pagamento.regra.nome)} <small>${diaCurto.format(g.pagamento.data)}</small>`}</h2>
        <strong class="${g.falta ? "" : "positivo"}">${g.falta ? `falta ${reais(g.falta)}` : "tudo pago ✓"}</strong>
      </div>
      <ul class="compromissos">${g.itens.map(linha).join("")}</ul>
    </section>`).join("")}

    ${grupos.length ? "" : '<p class="bloco apagado pequeno">Nenhuma conta cadastrada. Cadastre em Ajustes → Contas fixas.</p>'}`;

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
    const b = e.target.closest("[data-pagar]");
    if (!b) return;
    const resposta = b.dataset.pagar;
    perguntando = null;
    if (resposta === "cancelar") return mostrarContas(raiz);
    // Valor real (conta de luz/água muda todo mês): usa o que a pessoa digitou.
    const item = itens[Number(b.dataset.i)];
    const pago = paraCentavos(b.closest(".pergunta").querySelector('[name="valorPago"]').value) ?? (item.total ?? item.valor);
    gravar(marcarPago({ config, estado, item: { ...item, valor: pago, ...(item.tipo === "fatura" ? { total: pago } : {}) },
                        hoje: h, descontar: resposta === "sim" }));
  };
}
