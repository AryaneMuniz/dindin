// lancar.js — tela "Gastei" (e "Entrou dinheiro"). Feita para ser rápida:
// abre com o teclado de números pronto, um toque na categoria, um em Salvar.

import { seloCategoria } from "./categorias.js";
import { carregar, salvarEstado, salvarConfig } from "./armazenamento.js";
import { adicionarLancamento, editarLancamento, gastoDoDia } from "./lancamentos.js";
import { podeGastar } from "./projecao.js";
import { sugerirCategoria, descricoesFrequentes, avisosDeLimite } from "./sugestao.js";
import { anotarDivida } from "./devem.js";
import { vencimentoDaCompra, dividirParcelas } from "./cartoes.js";
import { hoje, chave, lerChave } from "./datas.js";
import { paraCentavos, calcularValor, reais } from "./dinheiro.js";
import { CATEGORIAS_PADRAO } from "./secoes.js";
import { esc, novoId, $, diaCurto } from "./ui.js";

// Rascunho: o que a pessoa está digitando fica salvo no aparelho a cada tecla.
// Se o iPhone fechar o app em segundo plano, ao voltar o formulário está como estava.
const CHAVE_RASCUNHO = "dindin.rascunho.lancar";
const lerRascunho = () => { try { return JSON.parse(localStorage.getItem(CHAVE_RASCUNHO)); } catch { return null; } };
const limparRascunho = () => localStorage.removeItem(CHAVE_RASCUNHO);

// Editar: a tela de lista chama editar(id, "gastos") e abre o #lancar já preenchido.
let editando = null; // { id, voltar }
export function editar(id, voltar = "inicio") { editando = { id, voltar }; }
// Preencher: outra tela (o conferir extrato) abre o #lancar já com valor, data e descrição.
let preenchido = null; // { tipo, valor, data, descricao }
export function preencher(dados) { preenchido = dados; }

export function mostrarLancar(raiz, irPara, avisar, { tipoInicial = "gasto" } = {}) {
  const { config, estado } = carregar();
  const ed = editando && estado.lancamentos.find((l) => l.id === editando.id);
  const voltarPara = editando?.voltar ?? "inicio";
  editando = null;
  if (ed) tipoInicial = ed.tipo;
  const pre = ed ? null : preenchido;
  preenchido = null;
  if (pre) tipoInicial = pre.tipo;
  const cartoes = config.cartoes ?? [];
  // Categorias que mais usa (últimos 60 dias) primeiro; o resto na ordem dos Ajustes.
  const uso = new Map();
  const desde = chave(new Date(Date.now() - 60 * 86400000));
  for (const l of estado.lancamentos) if (l.tipo === "gasto" && l.data >= desde) uso.set(l.categoria, (uso.get(l.categoria) ?? 0) + 1);
  const ordem = config.categorias ?? CATEGORIAS_PADRAO;
  const categorias = [...ordem].sort((a, b) => (uso.get(b) ?? 0) - (uso.get(a) ?? 0) || ordem.indexOf(a) - ordem.indexOf(b));
  // Lembra a última forma usada, mas começa no débito se nunca usou (meta: usar mais débito 😉)
  const ultima = estado.ultimaForma ?? { forma: "debito", cartaoId: cartoes[0]?.id };

  raiz.innerHTML = `
    <header class="topo lancar-topo">
      <button type="button" class="fechar" data-nav="voltar" aria-label="Fechar sem salvar">×</button>
      ${ed ? '<strong class="titulo-tela">Editar</strong>' : ""}
      <div class="segmentado" role="radiogroup">
        <label><input type="radio" name="tipo" value="gasto"${tipoInicial === "gasto" ? " checked" : ""}><span>Gastei</span></label>
        <label><input type="radio" name="tipo" value="entrada"${tipoInicial === "entrada" ? " checked" : ""}><span>Entrou</span></label>
      </div>${ed ? "" : "<span></span>"}
    </header>
    <form class="form lancar" data-tipo="gasto" novalidate>
      <label class="campo-valor"><span aria-hidden="true">R$</span>
        <input name="valor" class="valor-grande" inputmode="decimal" placeholder="0,00" autocomplete="off" aria-label="Valor em reais">
        <button type="button" class="mais-conta" data-acao="somar" aria-label="Somar outro valor">+</button></label>
      <p class="conta-total pequeno apagado" aria-live="polite" hidden></p>

      <fieldset class="so-gasto chips" aria-label="Categoria">
        ${categorias.map((c, i) => `<label${i >= 6 ? ' class="extra"' : ""}><input type="radio" name="categoria" value="${esc(c)}"><span>${seloCategoria(c)}${esc(c)}</span></label>`).join("")}
        ${categorias.length > 6 ? `<button type="button" class="chip-mais" data-acao="todas" aria-label="Mostrar todas as categorias">+${categorias.length - 6}</button>` : ""}
      </fieldset>

      <fieldset class="so-gasto segmentado largo" aria-label="Forma de pagamento">
        <label><input type="radio" name="forma" value="debito"${ultima.forma !== "credito" ? " checked" : ""}><span>Débito / Pix</span></label>
        <label><input type="radio" name="forma" value="credito"${ultima.forma === "credito" && cartoes.length ? " checked" : ""}${cartoes.length ? "" : " disabled"}><span>Crédito</span></label>
      </fieldset>
      ${cartoes.length ? "" : '<p class="so-gasto pequeno apagado">Para lançar no crédito, cadastre um cartão em Ajustes.</p>'}

      <div class="so-credito">
        ${cartoes.length > 1 ? `<fieldset class="chips" aria-label="Cartão">
          ${cartoes.map((c) => `<label><input type="radio" name="cartaoId" value="${esc(c.id)}"${c.id === (ultima.cartaoId ?? cartoes[0].id) ? " checked" : ""}><span>${esc(c.nome)}</span></label>`).join("")}
        </fieldset>` : cartoes.length ? `<input type="hidden" name="cartaoId" value="${esc(cartoes[0].id)}">` : ""}
        <label class="em-linha">Parcelas<select name="parcelas">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i === 0 ? "À vista" : `${i + 1}x`}</option>`).join("")}</select></label>
        <p class="pequeno info-fatura"></p>
      </div>

      <div class="dupla">
        <input name="descricao" placeholder="Descrição" autocomplete="off" list="descricoes" aria-label="Descrição">
        <input name="data" type="date" value="${chave(hoje())}" aria-label="Data">
      </div>
      <datalist id="descricoes">${descricoesFrequentes(estado.lancamentos).map((d) => `<option value="${esc(d)}">`).join("")}</datalist>

      ${ed ? "" : `
      <label class="check so-gasto dividir"><input name="dividir" type="checkbox"> Dividir com alguém</label>
      <div class="so-dividir">
        <label>Quem<input name="pessoa" list="pessoas" autocomplete="off" placeholder="Ex.: Ana"></label>
        <label>Quanto vai te pagar<input name="parte" inputmode="decimal" placeholder="0,00"></label>
        <datalist id="pessoas">${[...new Set((estado.devem ?? []).map((d) => d.pessoa))].map((p) => `<option value="${esc(p)}">`).join("")}</datalist>
      </div>`}


      <div class="so-futura">
        <p class="pequeno info-futura">Data no futuro: vira uma <strong>entrada programada</strong>. Ela aparece em "Vai entrar" e, no dia, o app pergunta se caiu.</p>
        <label class="check"><input name="contarAntes" type="checkbox">
          Já contar no "pode gastar" antes de cair (só se cair antes do próximo pagamento)</label>
      </div>

      <p class="erro" role="alert" hidden></p>
      <div class="botoes fixos"><div class="previa" aria-live="polite" hidden></div>${ed ? '<button type="button" class="link repetir" data-acao="repetir">Lançar de novo, com data de hoje</button>' : ""}<button type="submit" class="primario">Salvar</button></div>
    </form>`;

  const form = $("form", raiz);
  const valorCampo = $('[name="valor"]', form);

  // Editando: preenche com o lançamento. Senão, volta o rascunho (campo por campo, pelo "name").
  if (ed) {
    $(".segmentado[role=radiogroup]", raiz).hidden = true; // gasto continua gasto
    valorCampo.value = (ed.valor / 100).toFixed(2).replace(".", ",");
    const marcar = (nome, v) => { const el = raiz.querySelector(`[name="${nome}"][value="${CSS.escape(v ?? "")}"]`); if (el) el.checked = true; };
    marcar("categoria", ed.categoria);
    marcar("forma", ed.forma ?? "debito");
    if (ed.cartaoId) marcar("cartaoId", ed.cartaoId);
    $('[name="parcelas"]', form).value = String(ed.parcelas?.length ?? ed.nParcelas ?? 1);
    $('[name="descricao"]', form).value = ed.descricao ?? "";
    $('[name="data"]', form).value = ed.data;
    $('[name="data"]', form).max = chave(hoje()); // editar não vira entrada programada
  }
  const rascunho = ed || pre ? null : lerRascunho();
  if (pre) {
    valorCampo.value = (pre.valor / 100).toFixed(2).replace(".", ",");
    $('[name="descricao"]', form).value = pre.descricao ?? "";
    $('[name="data"]', form).value = pre.data;
  }
  if (rascunho) {
    for (const [nome, v] of Object.entries(rascunho)) {
      for (const el of raiz.querySelectorAll(`[name="${nome}"]`)) {
        if (el.type === "radio") el.checked = el.value === v;
        else if (el.type === "checkbox") el.checked = Boolean(v);
        else if (el.type !== "hidden") el.value = v;
      }
    }
  }
  function guardarRascunho() {
    if (ed) return;
    const dados = {};
    for (const el of raiz.querySelectorAll("input[name], select[name]")) {
      if (el.type === "hidden") continue;
      if (el.type === "radio") { if (el.checked) dados[el.name] = el.value; }
      else if (el.type === "checkbox") dados[el.name] = el.checked;
      else dados[el.name] = el.value;
    }
    localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(dados));
  }
  valorCampo.focus();

  // Mostra "cai na fatura que vence 10/01" enquanto a pessoa preenche.
  function atualizar() {
    const conta = $(".conta-total", form);
    const temConta = /\d[+\-]/.test(valorCampo.value);
    const resultado = temConta ? calcularValor(valorCampo.value) : null;
    conta.hidden = !temConta;
    conta.textContent = resultado == null ? "" : `= ${reais(resultado)}`;
    const tipo = $('[name="tipo"]:checked', raiz).value;
    const forma = $('[name="forma"]:checked', form)?.value;
    form.dataset.tipo = tipo;
    form.dataset.forma = tipo === "gasto" ? forma : "";
    form.dataset.futura = tipo === "entrada" && $('[name="data"]', form).value > chave(hoje()) ? "sim" : "";
    form.dataset.dividir = tipo === "gasto" && $('[name="dividir"]', form)?.checked ? "sim" : "";
    const info = $(".info-fatura", form);
    if (tipo !== "gasto" || forma !== "credito") return;
    const cartao = cartoes.find((c) => c.id === $('[name="cartaoId"]:checked, [name="cartaoId"][type="hidden"]', form)?.value);
    const data = $('[name="data"]', form).value;
    if (!cartao || !data) return;
    const venc = diaCurto.format(vencimentoDaCompra(cartao, lerChave(data)));
    const n = Number($('[name="parcelas"]', form).value);
    const valor = calcularValor(valorCampo.value);
    info.textContent = n === 1
      ? `Cai na fatura do ${cartao.nome} que vence ${venc}.`
      : `${n}x${valor ? ` de ${reais(dividirParcelas(valor, n)[1])}` : ""} · a 1ª na fatura que vence ${venc}. Só ela pesa no "pode gastar" agora.`;
  }
  /** Os dados do lançamento, como estão no formulário agora. */
  function lerDados(valor, data, id) {
    const tipo = form.dataset.tipo;
    const forma = tipo === "gasto" ? $('[name="forma"]:checked', form).value : null;
    const cartaoId = forma === "credito" ? $('[name="cartaoId"]:checked, [name="cartaoId"][type="hidden"]', form)?.value : null;
    return {
      id, tipo, data, valor,
      categoria: tipo === "gasto" ? $('[name="categoria"]:checked', form)?.value ?? "Outros" : null,
      descricao: $('[name="descricao"]', form).value.trim(),
      forma, cartaoId,
      nParcelas: forma === "credito" ? Number($('[name="parcelas"]', form).value) : 1,
      criadoEm: new Date().toISOString(),
    };
  }

  // Prévia: faz a conta COMO SE já tivesse salvo (num estado de mentirinha, que não é
  // gravado) e mostra o que muda: o "pode gastar" de hoje, a fatura e se falta dinheiro.
  const dia = hoje();
  const contaDoDia = (est) => podeGastar({ config, estado: est, hoje: dia, gastoHoje: gastoDoDia({ config, estado: est, hoje: dia }) });
  const deHoje = (r) => (r.noVermelho ? 0 : r.restaHoje);
  const antes = contaDoDia(estado);
  const semHoje = antes && podeGastar({ config, estado, hoje: dia });
  let espera;
  function previa() {
    clearTimeout(espera);
    espera = setTimeout(() => {
      const caixa = $(".previa", form);
      const valor = calcularValor(valorCampo.value);
      const data = $('[name="data"]', form).value;
      if (!antes || !(valor > 0) || !data || form.dataset.futura === "sim") { caixa.hidden = true; return; }
      const id = ed ? ed.id : "previa";
      let depois;
      try {
        const dados = lerDados(valor, data, id);
        depois = ed ? editarLancamento({ config, estado, id, dados }) : adicionarLancamento({ config, estado, dados });
      } catch { caixa.hidden = true; return; }
      const r = contaDoDia(depois);
      const a = Math.max(0, deHoje(antes)), b = Math.max(0, deHoje(r));
      const linhas = [`<div class="linha-bloco"><span>Pode gastar hoje</span>
        <strong>${a === b ? `${reais(a)} <small>não muda</small>` : `${reais(a)} → <b class="${b < a ? "desce" : "sobe"}">${reais(b)}</b>`}</strong></div>`];
      const l = depois.lancamentos.find((x) => x.id === id);
      if (l?.forma === "credito" && l.parcelas?.[0]) {
        const venc = l.parcelas[0].fatura;
        const fa = estado.faturas?.[l.cartaoId]?.[venc] ?? 0, fb = depois.faturas[l.cartaoId][venc];
        linhas.push(`<div class="linha-bloco"><span>Fatura ${diaCurto.format(lerChave(venc))}</span><strong>${reais(fa)} → <b>${reais(fb)}</b></strong></div>`);
      }
      // Falta dinheiro? Conta só com o dinheiro que vai existir (sem devolver o gasto de hoje).
      const fim = podeGastar({ config, estado: depois, hoje: dia });
      if (fim.noVermelho && !semHoje.noVermelho) linhas.push(`<p class="pequeno negativo">Ficariam faltando ${reais(-fim.sobra)} ${fim.dias === 1 ? "hoje" : `até ${diaCurto.format(fim.ate)}`}</p>`);
      else if (deHoje(r) < 0) linhas.push(`<p class="pequeno negativo">Passa ${reais(-deHoje(r))} do que dá para hoje</p>`);
      // o "por dia" só aparece quando aperta (no crédito ele pode até subir: a fatura vem depois)
      else if (r.porDia < antes.porDia) linhas.push(`<p class="pequeno apagado">${reais(antes.porDia)}/dia → ${reais(r.porDia)}/dia até ${diaCurto.format(r.ate)}</p>`);
      caixa.innerHTML = linhas.join("");
      caixa.hidden = false;
    }, 120);
  }

  // Categoria automática: escreveu uma descrição que já usou → a categoria da última vez.
  // Se a pessoa tocar numa categoria, ela manda (o app não troca mais).
  let categoriaEscolhida = Boolean(ed) || Boolean($('[name="categoria"]:checked', form));
  form.addEventListener("change", (e) => { if (e.target.name === "categoria" && e.isTrusted) categoriaEscolhida = true; });
  function sugerir(e) {
    if (e.target.name !== "descricao" || categoriaEscolhida) return;
    const cat = sugerirCategoria(estado.lancamentos, e.target.value);
    const el = cat && form.querySelector(`[name="categoria"][value="${CSS.escape(cat)}"]`);
    if (!el || el.checked) return;
    el.checked = true;
    el.closest("label").classList.add("sugerida");
    setTimeout(() => el.closest("label").classList.remove("sugerida"), 700);
  }

  raiz.addEventListener("input", (e) => { sugerir(e); atualizar(); previa(); guardarRascunho(); });
  raiz.addEventListener("change", (e) => {
    // Marcou "dividir": já sugere metade.
    if (e.target.name === "dividir" && e.target.checked && !$('[name="parte"]', form).value) {
      const v = calcularValor(valorCampo.value);
      if (v) $('[name="parte"]', form).value = (Math.round(v / 2) / 100).toFixed(2).replace(".", ",");
    }
    atualizar(); previa(); guardarRascunho();
  });
  atualizar();
  previa();

  raiz.addEventListener("click", (e) => {
    if (e.target.closest('[data-acao="somar"]')) {
      // O teclado de números do iPhone não tem "+": o botão põe o sinal e devolve o foco.
      if (valorCampo.value && !/[+\-]$/.test(valorCampo.value)) valorCampo.value += "+";
      valorCampo.focus();
      atualizar(); previa(); guardarRascunho();
      return;
    }
    if (e.target.closest('[data-acao="repetir"]')) { repetirAgora = true; return form.requestSubmit(); }
    const mais = e.target.closest('[data-acao="todas"]');
    if (mais) { mais.closest("fieldset").dataset.todas = "1"; mais.remove(); return; }
    if (e.target.closest('[data-nav="voltar"]')) { if (!ed) limparRascunho(); irPara(voltarPara); }
  });

  let repetirAgora = false; // "Lançar de novo": cópia com a data de hoje, o original fica igual
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const repetir = repetirAgora && ed;
    repetirAgora = false;
    const erro = $(".erro", form);
    const valor = calcularValor(valorCampo.value);
    const data = $('[name="data"]', form).value;
    if (!valor || valor <= 0) { erro.textContent = "Digite o valor."; erro.hidden = false; return valorCampo.focus(); }
    if (repetir) {
      const copia = lerDados(valor, chave(hoje()), novoId());
      salvarEstado(adicionarLancamento({ config, estado, dados: copia }));
      avisar(`${reais(valor)} lançado de novo ✓`);
      return irPara("inicio");
    }
    if (!data) { erro.textContent = "Escolha a data."; erro.hidden = false; return; }

    const tipo = form.dataset.tipo;
    const divide = form.dataset.dividir === "sim" && !ed;
    const pessoa = divide ? $('[name="pessoa"]', form).value.trim() : "";
    const parte = divide ? paraCentavos($('[name="parte"]', form).value) : null;
    if (divide && !pessoa) { erro.textContent = "Diga quem vai te pagar."; erro.hidden = false; return; }
    if (divide && !(parte > 0)) { erro.textContent = "Diga quanto vai te pagar."; erro.hidden = false; return; }

    // Entrada com data no futuro → entrada programada (fica na configuração, não mexe no saldo).
    if (form.dataset.futura === "sim" && !ed) {
      const novo = structuredClone(config);
      novo.entradasProgramadas = [...(novo.entradasProgramadas ?? []), {
        id: novoId(), nome: $('[name="descricao"]', form).value.trim() || "Entrada", valor, data,
        contarAntes: $('[name="contarAntes"]', form).checked,
      }];
      salvarConfig(novo);
      limparRascunho();
      avisar(`Entrada programada para ${diaCurto.format(lerChave(data))} ✓`);
      return irPara("inicio");
    }

    const dados = lerDados(valor, data, novoId());
    const { forma, cartaoId } = dados;

    if (ed) {
      salvarEstado(editarLancamento({ config, estado, id: ed.id, dados }));
      if (voltarPara === "inicio") avisar("Alterado ✓"); // o aviso só aparece na tela Hoje
      return irPara(voltarPara);
    }
    let novo = adicionarLancamento({ config, estado, dados });
    if (divide) novo = anotarDivida({ estado: novo, divida: { id: novoId(), pessoa, valor: parte,
      descricao: dados.descricao || dados.categoria, data, lancamentoId: dados.id } });
    if (tipo === "gasto") novo.ultimaForma = { forma, cartaoId: cartaoId ?? ultima.cartaoId };
    salvarEstado(novo);
    limparRascunho();
    // Esse gasto fez a categoria chegar perto do limite (ou passar)? Avisa junto.
    const anoMes = data.slice(0, 7);
    const eraAviso = new Set(avisosDeLimite({ config, estado, anoMes }).map((a) => `${a.categoria}${a.passou}`));
    const limite = avisosDeLimite({ config, estado: novo, anoMes })
      .find((a) => a.categoria === dados.categoria && !eraAviso.has(`${a.categoria}${a.passou}`));
    const extra = !limite ? "" : limite.passou ? ` · ${limite.categoria} passou do limite` : ` · ${limite.categoria} em ${Math.round(limite.uso * 100)}% do limite`;
    avisar(tipo === "entrada" ? `Entrada de ${reais(valor)} lançada ✓` : `${reais(valor)} lançado ✓${extra}`);
    irPara("inicio");
  });
}
