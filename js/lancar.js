// lancar.js — tela "Gastei" (e "Entrou dinheiro"). Feita para ser rápida:
// abre com o teclado de números pronto, um toque na categoria, um em Salvar.

import { carregar, salvarEstado } from "./armazenamento.js";
import { adicionarLancamento } from "./lancamentos.js";
import { vencimentoDaCompra, dividirParcelas } from "./cartoes.js";
import { hoje, chave, lerChave } from "./datas.js";
import { paraCentavos, reais } from "./dinheiro.js";
import { CATEGORIAS_PADRAO } from "./secoes.js";
import { esc, novoId, $, diaCurto } from "./ui.js";

export function mostrarLancar(raiz, irPara, avisar) {
  const { config, estado } = carregar();
  const cartoes = config.cartoes ?? [];
  const categorias = config.categorias ?? CATEGORIAS_PADRAO;
  // Lembra a última forma usada, mas começa no débito se nunca usou (meta: usar mais débito 😉)
  const ultima = estado.ultimaForma ?? { forma: "debito", cartaoId: cartoes[0]?.id };

  raiz.innerHTML = `
    <header class="topo linha-topo">
      <button type="button" class="link" data-nav="voltar">← Voltar</button>
      <div class="segmentado" role="radiogroup">
        <label><input type="radio" name="tipo" value="gasto" checked><span>Gastei</span></label>
        <label><input type="radio" name="tipo" value="entrada"><span>Entrou</span></label>
      </div><span></span>
    </header>
    <form class="form lancar" data-tipo="gasto" novalidate>
      <input name="valor" class="valor-grande" inputmode="decimal" placeholder="R$ 0,00" autocomplete="off" aria-label="Valor">

      <fieldset class="so-gasto chips" aria-label="Categoria">
        ${categorias.map((c, i) => `<label><input type="radio" name="categoria" value="${esc(c)}"><span>${esc(c)}</span></label>`).join("")}
      </fieldset>

      <fieldset class="so-gasto segmentado largo" aria-label="Forma de pagamento">
        <label><input type="radio" name="forma" value="debito"${ultima.forma !== "credito" ? " checked" : ""}><span>Débito / Pix</span></label>
        <label><input type="radio" name="forma" value="credito"${ultima.forma === "credito" && cartoes.length ? " checked" : ""}${cartoes.length ? "" : " disabled"}><span>Crédito</span></label>
      </fieldset>
      ${cartoes.length ? "" : '<p class="so-gasto pequeno apagado">Para lançar no crédito, cadastre um cartão em ⚙️ Configurações.</p>'}

      <div class="so-credito">
        ${cartoes.length > 1 ? `<fieldset class="chips" aria-label="Cartão">
          ${cartoes.map((c) => `<label><input type="radio" name="cartaoId" value="${esc(c.id)}"${c.id === (ultima.cartaoId ?? cartoes[0].id) ? " checked" : ""}><span>${esc(c.nome)}</span></label>`).join("")}
        </fieldset>` : cartoes.length ? `<input type="hidden" name="cartaoId" value="${esc(cartoes[0].id)}">` : ""}
        <label>Parcelas<select name="parcelas">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i === 0 ? "À vista" : `${i + 1}x`}</option>`).join("")}</select></label>
        <p class="pequeno info-fatura"></p>
      </div>

      <label>Descrição <small>(opcional)</small><input name="descricao" placeholder="Ex.: padaria" autocomplete="off"></label>
      <label>Data<input name="data" type="date" value="${chave(hoje())}"></label>

      <p class="erro" role="alert" hidden></p>
      <button type="submit" class="primario">Salvar</button>
    </form>`;

  const form = $("form", raiz);
  const valorCampo = $('[name="valor"]', form);
  valorCampo.focus();

  // Mostra "cai na fatura que vence 10/01" enquanto a pessoa preenche.
  function atualizar() {
    const tipo = $('[name="tipo"]:checked', raiz).value;
    const forma = $('[name="forma"]:checked', form)?.value;
    form.dataset.tipo = tipo;
    form.dataset.forma = tipo === "gasto" ? forma : "";
    const info = $(".info-fatura", form);
    if (tipo !== "gasto" || forma !== "credito") return;
    const cartao = cartoes.find((c) => c.id === $('[name="cartaoId"]:checked, [name="cartaoId"][type="hidden"]', form)?.value);
    const data = $('[name="data"]', form).value;
    if (!cartao || !data) return;
    const venc = diaCurto.format(vencimentoDaCompra(cartao, lerChave(data)));
    const n = Number($('[name="parcelas"]', form).value);
    const valor = paraCentavos(valorCampo.value);
    info.textContent = n === 1
      ? `Cai na fatura do ${cartao.nome} que vence ${venc}.`
      : `${n}x${valor ? ` de ${reais(dividirParcelas(valor, n)[1])}` : ""} · a 1ª na fatura que vence ${venc}. Só ela pesa no "pode gastar" agora.`;
  }
  raiz.addEventListener("input", atualizar);
  raiz.addEventListener("change", atualizar);
  atualizar();

  raiz.addEventListener("click", (e) => {
    if (e.target.closest('[data-nav="voltar"]')) irPara("inicio");
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const erro = $(".erro", form);
    const valor = paraCentavos(valorCampo.value);
    const data = $('[name="data"]', form).value;
    if (!valor || valor <= 0) { erro.textContent = "Digite o valor."; erro.hidden = false; return valorCampo.focus(); }
    if (!data) { erro.textContent = "Escolha a data."; erro.hidden = false; return; }

    const tipo = form.dataset.tipo;
    const forma = tipo === "gasto" ? $('[name="forma"]:checked', form).value : null;
    const cartaoId = forma === "credito" ? $('[name="cartaoId"]:checked, [name="cartaoId"][type="hidden"]', form)?.value : null;
    const dados = {
      id: novoId(), tipo, data, valor,
      categoria: tipo === "gasto" ? $('[name="categoria"]:checked', form)?.value ?? "Outros" : null,
      descricao: $('[name="descricao"]', form).value.trim(),
      forma, cartaoId,
      nParcelas: forma === "credito" ? Number($('[name="parcelas"]', form).value) : 1,
      criadoEm: new Date().toISOString(),
    };

    const novo = adicionarLancamento({ config, estado, dados });
    if (tipo === "gasto") novo.ultimaForma = { forma, cartaoId: cartaoId ?? ultima.cartaoId };
    salvarEstado(novo);
    avisar(tipo === "entrada" ? `Entrada de ${reais(valor)} lançada ✓` : `${reais(valor)} lançado ✓`);
    irPara("inicio");
  });
}
