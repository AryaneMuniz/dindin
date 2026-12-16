// inicio.js — aba "Hoje": quanto posso gastar hoje, e o que pagar.
// Tela enxuta: o número grande, uma linha embaixo e a conta escondida em "ver a conta".

import { carregar, salvarConfig, salvarEstado } from "./armazenamento.js";
import { hoje, chave, pagamentoAtual } from "./datas.js";
import { podeGastar, eventosFuturos } from "./projecao.js";
import { listarCompromissos, entradasAReceber } from "./compromissos.js";
import { marcarPago, desmarcarPago, receber, ajustarSaldo, chaveRecebimento } from "./acoes.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { gastoDoDia, removerLancamento, adicionarLancamento } from "./lancamentos.js";
import { itemHtml } from "./gastos.js";
import { esc, $, novoId, diaExtenso, diaCurto } from "./ui.js";

let escondidos = new Set(); // "ainda não caiu" — some até a próxima vez que abrir o app
let aviso = "";             // mensagem rápida ("R$ 30 lançado ✓") para a próxima vez que a tela abrir
let perguntando = null;     // id do compromisso que está perguntando "tirar do saldo?"
let verConta = false;       // "ver a conta" aberto
let verPagas = false;       // mostrar as contas já pagas

export function avisar(mensagem) {
  aviso = mensagem;
}

export function mostrarInicio(raiz, irPara) {
  let { config, estado } = carregar();
  const dataHoje = hoje();
  const atual = pagamentoAtual(config.pagamentos, dataHoje);
  const gastoHoje = gastoDoDia({ config, estado, hoje: dataHoje });
  const r = podeGastar({ config, estado, hoje: dataHoje, gastoHoje });

  if (!r) {
    raiz.innerHTML = `
      <p class="erro">Nenhum pagamento futuro encontrado. Confira os pagamentos em Ajustes.</p>
      <button class="primario" data-nav="config">Abrir Ajustes</button>`;
    raiz.onclick = (e) => e.target.dataset.nav && irPara("config");
    return;
  }
  const proximo = r.proximo;
  // "A pagar" = as mesmas contas e faturas que entram na conta do "pode gastar"
  // (até o fim do horizonte), mais guardar/investir do período atual.
  const contasEFaturas = eventosFuturos({ config, estado, hoje: dataHoje, ate: r.horizonte, contarAntes: true, comPagos: true })
    .filter((e) => e.tipo === "conta" || e.tipo === "fatura")
    .map((e) => ({ id: e.id, tipo: e.tipo, nome: e.nome, data: e.data, valor: -e.valor, pago: Boolean(e.pago),
                   ...(e.tipo === "fatura" ? { cartaoId: e.cartaoId, venc: e.venc, total: -e.valor } : {}) }));
  const metas = listarCompromissos({ config, estado, hoje: dataHoje, atual, proximo })
    .filter((c) => c.tipo === "reserva" || c.tipo === "investir");
  const compromissos = [...contasEFaturas, ...metas].sort((a, b) => a.data - b.data);
  const aPagar = compromissos.filter((c) => !c.pago);
  const pagas = compromissos.filter((c) => c.pago);
  const aReceber = entradasAReceber({ config, estado, hoje: dataHoje, proximo });

  // O que está esperando confirmação "caiu?": o pagamento do período e entradas programadas do dia.
  const confirmar = [];
  if (atual) {
    const k = chaveRecebimento(atual);
    if (!estado.recebidos[k] && !escondidos.has(k)) {
      confirmar.push({ chave: k, tipo: "pagamento", nome: atual.regra.nome, data: atual.data, valor: atual.regra.valor });
    }
  }
  for (const e of aReceber.filter((x) => x.vencida)) {
    const k = `prog:${e.id}`;
    if (!escondidos.has(k)) confirmar.push({ chave: k, tipo: "programada", nome: e.nome, data: e.dataObj, valor: e.valor, ref: e });
  }
  const futuras = aReceber.filter((e) => !e.vencida);

  const ate = diaCurto.format(r.ate);
  let rotulo, valor, situacao, linha;
  if (r.noVermelho) {
    [rotulo, valor, situacao] = ["Pode gastar hoje", reais(0), "vermelho"];
    linha = `Faltam ${reais(-r.sobra)} até ${ate}`;
  } else if (r.estourou) {
    [rotulo, valor, situacao] = ["Passou do combinado em", reais(-r.restaHoje), "estourou"];
    linha = `Combinado: ${reais(r.porDia)}/dia até ${ate}`;
  } else {
    [rotulo, valor, situacao] = ["Pode gastar hoje", reais(r.restaHoje), "ok"];
    linha = `${reais(r.porDia)}/dia até ${ate}`;
  }

  const reservaAlvo = config.metas?.reservaAlvo ?? 0;
  const deHoje = estado.lancamentos.filter((l) => l.data === chave(dataHoje)).reverse();
  const nomesCartoes = new Map((config.cartoes ?? []).map((c) => [c.id, c.nome]));
  const mensagem = aviso;
  aviso = "";

  const linhaConta = (c, i) => `
        <li class="${c.pago ? "pago" : ""}">
          <label><input type="checkbox" data-item="${i}"${c.pago ? " checked" : ""}>
            <span class="nome">${esc(c.nome)}</span>
            <small>${c.tipo === "reserva" || c.tipo === "investir" ? "" : diaCurto.format(c.data)}</small>
            <strong>${reais(c.total ?? c.valor)}</strong></label>
          ${perguntando === c.id ? `
          <div class="pergunta">
            <p>Tirar <strong>${reais(c.total ?? c.valor)}</strong> do saldo?</p>
            <div class="botoes">
              <button type="button" class="primario" data-pagar="sim" data-i="${i}">Sim, paguei agora</button>
              <button type="button" class="secundario" data-pagar="nao" data-i="${i}">Não, já saiu</button>
            </div>
            <button type="button" class="link pequeno" data-pagar="cancelar">cancelar</button>
          </div>` : ""}
        </li>`;

  /** A conta do número grande: tudo que entra e sai até o dia mais apertado. */
  const contaHtml = () => `
      <div class="conta">
        <div class="linha-bloco"><span>Na conta</span><strong>${reais(estado.saldo.valor)}</strong></div>
        ${r.eventos.map((ev) => `
        <div class="linha-bloco"><span>${esc(ev.nome)} <small>${diaCurto.format(ev.data)}</small></span>
          <strong class="${ev.valor >= 0 ? "positivo" : ""}">${ev.valor >= 0 ? "+" : "−"} ${reais(Math.abs(ev.valor))}</strong></div>`).join("")}
        ${gastoHoje ? `<div class="linha-bloco"><span>Gastos de hoje <small>voltam pro dia</small></span><strong>+ ${reais(gastoHoje)}</strong></div>` : ""}
        <div class="linha-bloco total"><span>Sobra em ${ate}</span><strong class="${r.sobra < 0 ? "negativo" : ""}">${reais(r.sobra)}</strong></div>
        ${r.sobra >= 0 ? `<div class="linha-bloco"><span>÷ ${r.dias} dias</span><strong>${reais(r.porDia)}/dia</strong></div>` : ""}
        <p class="pequeno apagado">${ate} é o dia mais apertado da conta.
          <button type="button" class="link pequeno" data-abrir="outro-dia">${esc(proximo.regra.nome)} vai cair em outro dia?</button></p>
        <form class="inline" data-form="outro-dia" hidden>
          <input name="data" type="date" value="${chave(proximo.data)}">
          <button class="primario">Salvar</button>
        </form>
      </div>`;

  raiz.innerHTML = `
    <header class="topo linha-topo">
      <p class="saudacao">Oi${config.nome ? `, ${esc(config.nome)}` : ""}! · <span class="data">${diaExtenso.format(dataHoje)}</span></p>
      <button type="button" class="icone" data-nav="config" aria-label="Ajustes">⚙️</button>
    </header>

    ${confirmar.map((c) => `
    <section class="aviso-pagamento">
      <p>Caiu ${c.tipo === "pagamento" ? "o " : ""}<strong>${esc(c.nome)}</strong> (${diaCurto.format(c.data)})?</p>
      <div class="botoes">
        <button type="button" class="primario" data-recebi="${esc(c.chave)}">Sim, ${reais(c.valor)}</button>
        <button type="button" class="secundario" data-abrir="valor:${esc(c.chave)}">Outro valor</button>
        <button type="button" class="link" data-ainda-nao="${esc(c.chave)}">Ainda não</button>
      </div>
      <form class="inline" data-form="valor:${esc(c.chave)}" hidden>
        <input name="valor" inputmode="decimal" placeholder="0,00" value="${paraCampo(c.valor)}">
        <button class="primario">Confirmar</button>
      </form>
    </section>`).join("")}

    <section class="cartao" data-estado="${situacao}" aria-live="polite">
      <p class="rotulo">${rotulo}</p>
      <p class="valor">${valor}</p>
      <div class="linha-topo">
        <p class="proximo">${linha}</p>
        <button type="button" class="link pequeno" data-acao="conta" aria-expanded="${verConta}">${verConta ? "fechar" : "ver a conta"}</button>
      </div>
      ${verConta ? contaHtml() : ""}
    </section>

    <section class="bloco">
      <div class="linha-bloco"><span>Saldo</span>
        <span><strong>${reais(estado.saldo.valor)}</strong> <button type="button" class="link pequeno" data-abrir="ajustar">ajustar</button></span></div>
      <form class="inline" data-form="ajustar" hidden>
        <input name="valor" inputmode="decimal" value="${paraCampo(estado.saldo.valor)}" aria-label="Saldo do banco">
        <button class="primario">Salvar</button>
      </form>
      ${gastoHoje ? `<div class="linha-bloco"><span>Gastei hoje</span><strong>${reais(gastoHoje)}</strong></div>` : ""}
      ${reservaAlvo > 0 ? `
      <div class="linha-bloco"><span>Reserva</span><strong>${reais(estado.reserva)} <small>de ${reais(reservaAlvo)}</small></strong></div>
      <div class="progresso"><span style="width:${Math.min(100, (estado.reserva / reservaAlvo) * 100)}%"></span></div>` : ""}
    </section>

    ${deHoje.length ? `
    <section class="bloco">
      <h2>Hoje</h2>
      <ul class="lancamentos">${deHoje.map((l) => itemHtml(l, nomesCartoes)).join("")}</ul>
    </section>` : ""}

    ${compromissos.length ? `
    <section class="bloco">
      <div class="linha-topo"><h2>A pagar</h2>
        ${pagas.length ? `<button type="button" class="link pequeno" data-acao="pagas">${verPagas ? "esconder pagas" : `${pagas.length} paga${pagas.length > 1 ? "s" : ""} ✓`}</button>` : ""}</div>
      ${aPagar.length ? `<ul class="compromissos">${aPagar.map((c) => linhaConta(c, compromissos.indexOf(c))).join("")}</ul>`
        : '<p class="apagado pequeno">Tudo pago ✓</p>'}
      ${verPagas ? `<ul class="compromissos">${pagas.map((c) => linhaConta(c, compromissos.indexOf(c))).join("")}</ul>` : ""}
    </section>` : ""}

    <section class="bloco">
      <div class="linha-topo"><h2>Vai entrar</h2><button type="button" class="link pequeno" data-nav="entrada">+ programar</button></div>
      ${futuras.length ? `<ul class="lancamentos">${futuras.map((e) => `
        <li class="entrada">
          <span class="nome">${esc(e.nome)}<small>${diaCurto.format(e.dataObj)}</small></span>
          <strong>+ ${reais(e.valor)}</strong>
          <button type="button" class="apagar" data-apagar-prog="${esc(e.id)}" aria-label="Apagar entrada programada">×</button>
        </li>`).join("")}</ul>` : ""}
    </section>

    ${mensagem ? `<p class="toast" role="status">${esc(mensagem)}</p>` : ""}`;

  if (mensagem) setTimeout(() => { const t = $(".toast", raiz); if (t) t.hidden = true; }, 2500);

  // ---------- interações ----------
  const salvarEAtualizar = (novo) => {
    if (novo.config) { config = novo.config; salvarConfig(config); }
    if (novo.estado) { estado = novo.estado; salvarEstado(estado); }
    mostrarInicio(raiz, irPara);
  };

  /** Confirma um "caiu?" (pagamento do período ou entrada programada). */
  const confirmarRecebido = (k, valorRecebido) => {
    const c = confirmar.find((x) => x.chave === k);
    if (!c) return;
    if (c.tipo === "pagamento") {
      return salvarEAtualizar({ estado: receber({ estado, pagamento: atual, valor: valorRecebido, hoje: dataHoje }) });
    }
    // Entrada programada vira um lançamento de entrada (aparece nos gastos do mês) e fica marcada.
    const est = adicionarLancamento({
      config, estado,
      dados: { id: novoId(), tipo: "entrada", data: chave(dataHoje), valor: valorRecebido, descricao: c.nome, criadoEm: new Date().toISOString() },
    });
    est.recebidos[k] = { valor: valorRecebido, em: chave(dataHoje) };
    salvarEAtualizar({ estado: est });
  };

  /** Botão "×" com dois toques: o 1º arma, o 2º (em até 3 s) executa. */
  const doisToques = (botao, executar) => {
    if (botao.dataset.armado !== "1") {
      botao.dataset.armado = "1";
      botao.textContent = "Apagar?";
      setTimeout(() => { botao.dataset.armado = ""; botao.textContent = "×"; }, 3000);
      return;
    }
    executar();
  };

  raiz.onclick = (e) => {
    const alvo = (sel) => e.target.closest(sel);
    let el;
    if ((el = alvo("[data-nav]"))) return irPara(el.dataset.nav);
    if (alvo('[data-acao="conta"]')) { verConta = !verConta; return mostrarInicio(raiz, irPara); }
    if (alvo('[data-acao="pagas"]')) { verPagas = !verPagas; return mostrarInicio(raiz, irPara); }
    if ((el = alvo("[data-apagar]"))) {
      return doisToques(el, () => salvarEAtualizar({ estado: removerLancamento({ estado, id: el.dataset.apagar }) }));
    }
    if ((el = alvo("[data-apagar-prog]"))) {
      return doisToques(el, () => {
        const novo = structuredClone(config);
        novo.entradasProgramadas = (novo.entradasProgramadas ?? []).filter((x) => x.id !== el.dataset.apagarProg);
        salvarEAtualizar({ config: novo });
      });
    }
    if ((el = alvo("[data-recebi]"))) {
      const c = confirmar.find((x) => x.chave === el.dataset.recebi);
      return confirmarRecebido(c.chave, c.valor);
    }
    if ((el = alvo("[data-ainda-nao]"))) {
      escondidos.add(el.dataset.aindaNao);
      return mostrarInicio(raiz, irPara);
    }
    if ((el = alvo("[data-pagar]"))) {
      const resposta = el.dataset.pagar;
      perguntando = null;
      if (resposta === "cancelar") return mostrarInicio(raiz, irPara);
      const item = compromissos[Number(el.dataset.i)];
      return salvarEAtualizar(marcarPago({ config, estado, item, hoje: dataHoje, descontar: resposta === "sim" }));
    }
    if ((el = alvo("[data-abrir]"))) {
      const form = $(`[data-form="${el.dataset.abrir}"]`, raiz);
      form.hidden = !form.hidden;
      if (!form.hidden) $("input", form).focus();
    }
  };

  raiz.onchange = (e) => {
    const i = e.target.dataset.item;
    if (i === undefined) return;
    const item = compromissos[Number(i)];
    if (e.target.checked) {
      // Antes de marcar, pergunta se é para tirar do saldo (pagou agora) ou não (já tinha saído).
      perguntando = item.id;
      return mostrarInicio(raiz, irPara);
    }
    salvarEAtualizar(desmarcarPago({ config, estado, item, hoje: dataHoje }));
  };

  raiz.onsubmit = (e) => {
    e.preventDefault();
    const form = e.target.dataset.form;
    const campo = $("input", e.target).value;
    if (form.startsWith("valor:")) {
      const v = paraCentavos(campo);
      if (v != null) confirmarRecebido(form.slice("valor:".length), v);
    }
    if (form === "ajustar") {
      const v = paraCentavos(campo);
      if (v != null) salvarEAtualizar({ estado: ajustarSaldo({ estado, valor: v, hoje: dataHoje }) });
    }
    if (form === "outro-dia" && campo) {
      // Guarda "este mês caiu em outro dia" na regra: chave = data calculada original.
      const novo = structuredClone(config);
      const regra = novo.pagamentos.find((p) => p.id === proximo.regra.id);
      regra.ajustes = { ...(regra.ajustes ?? {}), [chave(proximo.original)]: campo };
      salvarEAtualizar({ config: novo });
    }
  };
}
