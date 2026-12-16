// inicio.js — a tela principal: "você pode gastar hoje".

import { carregar, salvarConfig, salvarEstado } from "./armazenamento.js";
import { hoje, chave, lerChave, proximoPagamento, pagamentoAtual } from "./datas.js";
import { calcularDia } from "./calculo.js";
import { listarCompromissos, totalPendente, entradasAReceber } from "./compromissos.js";
import { marcarPago, desmarcarPago, receber, ajustarSaldo, chaveRecebimento } from "./acoes.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { gastoDoDia, parcelasFuturas, removerLancamento, adicionarLancamento } from "./lancamentos.js";
import { itemHtml } from "./gastos.js";
import { esc, $, novoId, diaExtenso, diaCurto } from "./ui.js";

let escondidos = new Set(); // "ainda não caiu" — some até a próxima vez que abrir o app
let aviso = "";             // mensagem rápida ("R$ 30 lançado ✓") para a próxima vez que a tela abrir
let perguntando = null;     // id do compromisso que está perguntando "tirar do saldo?"

export function avisar(mensagem) {
  aviso = mensagem;
}

export function mostrarInicio(raiz, irPara) {
  let { config, estado } = carregar();
  const dataHoje = hoje();
  const atual = pagamentoAtual(config.pagamentos, dataHoje);
  const proximo = proximoPagamento(config.pagamentos, dataHoje);

  if (!proximo) {
    raiz.innerHTML = `
      <p class="erro">Nenhum pagamento futuro encontrado. Confira os pagamentos (talvez todos tenham "vale até" no passado).</p>
      <button class="primario" data-nav="config">Abrir configurações</button>`;
    raiz.onclick = (e) => e.target.dataset.nav && irPara("config");
    return;
  }

  const compromissos = listarCompromissos({ config, estado, hoje: dataHoje, atual, proximo });
  const aReceber = entradasAReceber({ config, estado, hoje: dataHoje, proximo });
  const contando = aReceber.filter((e) => e.contando).reduce((s, e) => s + e.valor, 0);
  const gastoHoje = gastoDoDia({ config, estado, hoje: dataHoje });
  const r = calcularDia({
    hoje: dataHoje,
    dataProximoPagamento: proximo.data,
    saldo: estado.saldo.valor,
    gastoHoje,
    // Entrada programada "contando" funciona como um compromisso ao contrário: soma no livre.
    compromissos: totalPendente(compromissos) - contando,
  });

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

  // O número grande é SEMPRE "quanto posso gastar hoje" (nunca negativo).
  // Quando as contas passam do saldo, ele fica R$ 0 e a frase de baixo explica quanto falta.
  const plural = r.dias === 1 ? "dia" : "dias";
  const ateQuando = `${diaCurto.format(proximo.data)} (${proximo.regra.nome})`;
  const pendente = totalPendente(compromissos);
  let rotulo, valor, situacao, explicacao;
  if (r.noVermelho) {
    [rotulo, valor, situacao] = ["Você pode gastar hoje", reais(0), "vermelho"];
    explicacao = `As contas até ${ateQuando} passam do que tem na conta em <strong>${reais(-r.livre)}</strong>. Veja a conta abaixo.`;
  } else if (r.estourou) {
    [rotulo, valor, situacao] = ["Hoje você passou do combinado em", reais(-r.restaHoje), "estourou"];
    explicacao = `O combinado era ${reais(r.porDia)} por dia. Amanhã o valor por dia se ajusta sozinho.`;
  } else {
    [rotulo, valor, situacao] = ["Você pode gastar hoje", reais(r.restaHoje), "ok"];
    explicacao = `São ${reais(r.porDia)} por dia por ${r.dias} ${plural}, até ${ateQuando}.`;
  }
  const reservaAlvo = config.metas?.reservaAlvo ?? 0;
  const deHoje = estado.lancamentos.filter((l) => l.data === chave(dataHoje)).reverse();
  const parcelas = parcelasFuturas({ config, estado, hoje: dataHoje });
  const nomesCartoes = new Map((config.cartoes ?? []).map((c) => [c.id, c.nome]));
  const mensagem = aviso;
  aviso = "";

  raiz.innerHTML = `
    <header class="topo linha-topo">
      <div><p class="saudacao">Oi${config.nome ? `, ${esc(config.nome)}` : ""}!</p>
        <h1 class="hoje">${diaExtenso.format(dataHoje)}</h1></div>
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
      <p class="proximo">${explicacao}</p>
      <p class="proximo pequeno">${esc(proximo.regra.nome)} cai em ${diaCurto.format(proximo.data)} ·
        <button type="button" class="link pequeno" data-abrir="outro-dia">caiu em outro dia?</button></p>
      <form class="inline" data-form="outro-dia" hidden>
        <input name="data" type="date" value="${chave(proximo.data)}">
        <button class="primario">Salvar</button>
      </form>
    </section>

    <section class="bloco conta">
      <h2>De onde vem esse número</h2>
      <div class="linha-bloco"><span>Na conta agora</span><strong>${reais(estado.saldo.valor)}</strong></div>
      <div class="linha-bloco"><span>− Contas e faturas até ${diaCurto.format(proximo.data)}</span><strong>− ${reais(pendente)}</strong></div>
      ${contando ? `<div class="linha-bloco"><span>+ Vai entrar até lá</span><strong>+ ${reais(contando)}</strong></div>` : ""}
      <div class="linha-bloco total"><span>= Sobra até ${diaCurto.format(proximo.data)}</span><strong class="${r.livre - gastoHoje < 0 ? "negativo" : ""}">${reais(r.livre - gastoHoje)}</strong></div>
      ${r.livre > 0 ? `
      <p class="pequeno apagado">Como o dia é dividido:</p>
      ${gastoHoje ? `<div class="linha-bloco"><span>Sobra no começo de hoje (com os ${reais(gastoHoje)} de hoje)</span><strong>${reais(r.livre)}</strong></div>` : ""}
      <div class="linha-bloco"><span>÷ ${r.dias} ${plural} até ${diaCurto.format(proximo.data)}</span><strong>${reais(r.porDia)} por dia</strong></div>
      <div class="linha-bloco"><span>− Já gastou hoje <small>(débito + crédito)</small></span><strong>− ${reais(gastoHoje)}</strong></div>
      <div class="linha-bloco total"><span>= Pode gastar hoje</span><strong>${reais(Math.max(0, r.restaHoje))}</strong></div>` : ""}
      <p class="pequeno apagado">Saldo atualizado em ${estado.saldo.em ? diaCurto.format(lerChave(estado.saldo.em)) : "—"}
        · <button type="button" class="link pequeno" data-abrir="ajustar">ajustar saldo</button>
        · <button type="button" class="link pequeno" data-nav="futuro">ver o futuro →</button></p>
      <form class="inline" data-form="ajustar" hidden>
        <input name="valor" inputmode="decimal" value="${paraCampo(estado.saldo.valor)}">
        <button class="primario">Salvar</button>
      </form>
    </section>

    <section class="bloco">
      <div class="linha-topo"><h2>Hoje</h2><button type="button" class="link pequeno" data-nav="gastos">ver gastos do mês →</button></div>
      ${deHoje.length ? `<ul class="lancamentos">${deHoje.map((l) => itemHtml(l, nomesCartoes)).join("")}</ul>`
        : '<p class="apagado pequeno">Nada lançado hoje. Toque em <strong>+ Gastei</strong> quando gastar.</p>'}
    </section>

    <section class="bloco">
      <div class="linha-topo"><h2>Contas até ${diaCurto.format(proximo.data)}</h2><button type="button" class="link pequeno" data-nav="faturas">ver faturas →</button></div>
      ${compromissos.length === 0 ? '<p class="apagado pequeno">Nada reservado. Cadastre contas, cartões e metas nas configurações.</p>' : ""}
      <ul class="compromissos">
        ${compromissos.map((c, i) => `
        <li class="${c.pago ? "pago" : ""}${c.fora > 0 ? " fora" : ""}">
          <label><input type="checkbox" data-item="${i}"${c.pago ? " checked" : ""}>
            <span class="nome">${esc(c.nome)}<small>${c.tipo === "reserva" || c.tipo === "investir" ? "separar" : `vence ${diaCurto.format(c.data)}`}${c.pago && estado.pagos[c.id]?.descontou === false ? " · já estava fora do saldo" : ""}${c.fora > 0 ? (c.valor > 0
              ? ` · só ${reais(c.valor)} (compras no app) conta agora; ${reais(c.fora)} de antes do app fica para o próximo pagamento`
              : " · compras de antes do app: fica para o próximo pagamento") : ""}</small></span>
            <strong>${reais(c.total ?? c.valor)}</strong></label>
          ${perguntando === c.id ? `
          <div class="pergunta">
            <p>Tirar <strong>${reais(c.total ?? c.valor)}</strong> do saldo agora?</p>
            <div class="botoes">
              <button type="button" class="primario" data-pagar="sim" data-i="${i}">Sim, paguei agora</button>
              <button type="button" class="secundario" data-pagar="nao" data-i="${i}">Não, o saldo já está certo</button>
            </div>
            <button type="button" class="link pequeno" data-pagar="cancelar">cancelar</button>
          </div>` : ""}
        </li>`).join("")}
      </ul>
      ${compromissos.length ? '<p class="pequeno apagado">Marque quando pagar ou separar. Se você pagou antes de atualizar o saldo no app, escolha "o saldo já está certo".</p>' : ""}
      ${parcelas > 0 ? `<div class="linha-bloco pequeno"><span>Parcelas em faturas dos próximos meses (aba Faturas)</span><strong>${reais(parcelas)}</strong></div>` : ""}
    </section>

    <section class="bloco">
      <div class="linha-topo"><h2>Vai entrar</h2><button type="button" class="link pequeno" data-nav="entrada">+ programar entrada</button></div>
      ${futuras.length ? `<ul class="lancamentos">${futuras.map((e) => `
        <li class="entrada">
          <span class="nome">${esc(e.nome)}<small>${diaCurto.format(e.dataObj)}${e.contando ? " · já contando no pode gastar" : e.contarAntes ? " · conta quando chegar o período" : " · conta quando cair"}</small></span>
          <strong>+ ${reais(e.valor)}</strong>
          <button type="button" class="apagar" data-apagar-prog="${esc(e.id)}" aria-label="Apagar entrada programada">×</button>
        </li>`).join("")}</ul>`
        : '<p class="apagado pequeno">Nenhuma entrada programada. Ex.: 13º, restituição, um freela combinado.</p>'}
    </section>

    ${reservaAlvo > 0 ? `
    <section class="bloco">
      <div class="linha-bloco"><span>Reserva de emergência</span><strong>${reais(estado.reserva)} de ${reais(reservaAlvo)}</strong></div>
      <div class="progresso"><span style="width:${Math.min(100, (estado.reserva / reservaAlvo) * 100)}%"></span></div>
      ${estado.reserva >= reservaAlvo ? '<p class="pequeno">🎉 Reserva completa! Agora pode investir.</p>' : ""}
    </section>` : ""}

    <p class="periodo">${atual ? `Período do ${esc(atual.regra.nome)} (desde ${diaCurto.format(atual.data)})` : ""}</p>

    <button type="button" class="primario flutuante" data-nav="lancar">+ Gastei</button>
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
      // Antes de marcar, pergunta se é para tirar do saldo (pagou agora) ou não (já estava fora).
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
