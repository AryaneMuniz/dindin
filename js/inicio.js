// inicio.js — aba "Hoje": quanto posso gastar hoje, e o que pagar.
// Tela enxuta: o número grande, uma linha embaixo e a conta escondida em "ver a conta".

import { carregar, salvarConfig, salvarEstado } from "./armazenamento.js";
import { hoje, chave, lerChave, pagamentoAtual, pagamentosEntre, somarDias } from "./datas.js";
import { podeGastar, itensAPagar } from "./projecao.js";
import { atalhos } from "./rapido.js";
import { precisaBackup, baixarBackup } from "./armazenamento.js";
import { entradasAReceber } from "./compromissos.js";
import { receber, ajustarSaldo, ajustarComRecebidos, chaveRecebimento } from "./acoes.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { gastoDoDia, removerLancamento, adicionarLancamento } from "./lancamentos.js";
import { itemHtml } from "./gastos.js";
import { editar } from "./lancar.js";
import { perguntaHtml, responder } from "./pagar.js";
import { esc, $, $$, novoId, diaExtenso, diaCurto } from "./ui.js";
import { icone } from "./icones.js";
import { numero, barra, focar } from "./movimento.js";
import { avisosDeLimite } from "./sugestao.js";
import { emAberto, receberDivida, apagarDivida } from "./devem.js";
import { sequencia, anotarCombinado } from "./resumo.js";

let pagandoAviso = null; // id da conta do aviso que está perguntando "paguei"
let escondidos = new Set(); // "ainda não caiu" — some até a próxima vez que abrir o app
let aviso = "";             // mensagem rápida ("R$ 30 lançado ✓") para a próxima vez que a tela abrir
let desfazerId = null;      // lançamento que o "desfazer" do aviso apaga (gasto rápido)
let verConta = false;       // "ver a conta" aberto

export function avisar(mensagem, idParaDesfazer = null) {
  aviso = mensagem;
  desfazerId = idParaDesfazer;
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
  // Anota o combinado de hoje (1ª vez que abre no dia) e conta a sequência até ontem.
  if (!r.noVermelho) {
    const anotado = anotarCombinado(estado, dataHoje, r.porDia);
    if (anotado !== estado) { estado = anotado; salvarEstado(estado); }
  }
  const seguidos = sequencia({ config, estado, hoje: dataHoje });
  const devendo = emAberto(estado).flatMap((g) => g.itens);
  const totalDevem = devendo.reduce((s, d) => s + d.valor, 0);
  // Resumo do que falta pagar (a lista completa fica na aba Contas).
  const aPagar = itensAPagar({ config, estado, hoje: dataHoje, ate: r.horizonte }).filter((c) => !c.pago);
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

  // Para o "ajustar saldo": o que pode JÁ estar dentro do saldo do banco sem ter sido
  // confirmado (o "caiu?" de hoje, mesmo escondido) e pagamentos dos próximos 5 dias
  // (às vezes o salário cai antes). Sem perguntar, o app somaria de novo.
  const pendentes = [];
  if (atual && !estado.recebidos[chaveRecebimento(atual)]) {
    pendentes.push({ tipo: "pagamento", p: atual, nome: atual.regra.nome, data: atual.data, valor: atual.regra.valor ?? 0, marcado: true });
  }
  for (const e of aReceber.filter((x) => x.vencida)) {
    pendentes.push({ tipo: "programada", e, nome: e.nome, data: e.dataObj, valor: e.valor, marcado: true });
  }
  for (const p of pagamentosEntre(config.pagamentos, somarDias(dataHoje, 1), somarDias(dataHoje, 5))) {
    if (estado.recebidos[chaveRecebimento(p)] || !(p.regra.valor > 0)) continue;
    pendentes.push({ tipo: "pagamento", p, nome: p.regra.nome, data: p.data, valor: p.regra.valor, marcado: false, antes: true });
  }

  const ate = diaCurto.format(r.ate);
  let rotulo, valor, situacao, linha;
  if (r.noVermelho) {
    [rotulo, valor, situacao] = ["Pode gastar hoje", 0, "vermelho"];
    // O dia mais apertado é hoje (contas atrasadas/de hoje): "até hoje" soa estranho.
    linha = r.dias === 1 ? `Faltam ${reais(-r.sobra)} para as contas de hoje` : `Faltam ${reais(-r.sobra)} até ${ate}`;
  } else if (r.limitadoHoje && r.restaHoje >= 0) {
    // A média conta com um dinheiro que ainda não caiu: hoje vale só o que tem na conta.
    [rotulo, valor, situacao] = ["Pode gastar hoje", r.restaHoje, "ok"];
    linha = r.esperando.chega
      ? `${reais(r.porDia)}/dia a partir de ${diaCurto.format(r.esperando.chega)}`
      : `${reais(r.porDia)}/dia quando ${r.esperando.nome} cair`;
  } else if (r.estourou) {
    [rotulo, valor, situacao] = ["Passou do combinado em", -r.restaHoje, "estourou"];
    linha = `Combinado: ${reais(r.porDia)}/dia até ${ate}`;
  } else {
    [rotulo, valor, situacao] = ["Pode gastar hoje", r.restaHoje, "ok"];
    // Sem gasto hoje, o número grande já é o valor por dia: não repete.
    linha = r.restaHoje === r.porDia ? `por dia até ${ate}` : `${reais(r.porDia)}/dia até ${ate}`;
  }

  const reservaAlvo = config.metas?.reservaAlvo ?? 0;
  const deHoje = estado.lancamentos.filter((l) => l.data === chave(dataHoje)).reverse();
  const nomesCartoes = new Map((config.cartoes ?? []).map((c) => [c.id, c.nome]));
  const mensagem = aviso;
  const podeDesfazer = desfazerId;
  aviso = "";
  desfazerId = null;
  const rapidos = atalhos({ estado, hoje: dataHoje })
    .filter((a) => a.dados.forma !== "credito" || (config.cartoes ?? []).some((c) => c.id === a.dados.cartaoId));
  // Lembrete: vence hoje ou amanhã (contas e faturas), e atrasadas.
  const amanha = chave(new Date(dataHoje.getFullYear(), dataHoje.getMonth(), dataHoje.getDate() + 1));
  const lembrar = aPagar.filter((c) => (c.tipo === "conta" || c.tipo === "fatura") &&
    (c.atrasado || [chave(dataHoje), amanha].includes(chave(c.original ?? c.data))));
  const quando = (c) => c.atrasado ? "Atrasada" : chave(c.original ?? c.data) === amanha ? "Amanhã" : "Hoje";
  const lembrarBackup = precisaBackup(estado, dataHoje);
  const limites = avisosDeLimite({ config, estado, anoMes: chave(dataHoje).slice(0, 7) });
  const oculto = document.body.hasAttribute("data-ocultar");

  /** A conta do número grande: tudo que entra e sai até o dia mais apertado. */
  const contaHtml = () => `
      <div class="conta">
        <div class="linha-bloco"><span>Na conta</span><strong>${reais(estado.saldo.valor)}</strong></div>
        ${r.eventos.map((ev, i) => `
        <${ev.id ? `button type="button" data-ev="${i}"` : "div"} class="linha-bloco${ev.id ? " ir-linha" : ""}"><span>${esc(ev.nome)} <small>${diaCurto.format(ev.data)}</small></span>
          <strong class="${ev.valor >= 0 ? "positivo" : ""}">${ev.valor >= 0 ? "+" : "−"} ${reais(Math.abs(ev.valor))}</strong></${ev.id ? "button" : "div"}>`).join("")}
        ${gastoHoje ? `<div class="linha-bloco"><span>Gastos de hoje <small>voltam pro dia</small></span><strong>+ ${reais(gastoHoje)}</strong></div>` : ""}
        <div class="linha-bloco total"><span>Sobra em ${ate}</span><strong class="${r.sobra < 0 ? "negativo" : ""}">${reais(r.sobra)}</strong></div>
        ${r.sobra >= 0 ? `<div class="linha-bloco"><span>÷ ${r.dias} dias</span><strong>${reais(r.porDia)}/dia</strong></div>` : ""}
        <p class="pequeno apagado"><button type="button" class="link pequeno" data-ir-dia>${ate}</button> é o dia mais apertado da conta.
          <button type="button" class="link pequeno" data-abrir="outro-dia">${esc(proximo.regra.nome)} vai cair em outro dia?</button></p>
        <form class="inline" data-form="outro-dia" hidden>
          <input name="data" type="date" value="${chave(proximo.data)}">
          <button class="primario">Salvar</button>
        </form>
      </div>`;

  raiz.innerHTML = `
    <header class="topo">
      <div class="linha-topo">
        <p class="saudacao">Oi${config.nome ? `, ${esc(config.nome)}` : ""}!<span class="data">${diaExtenso.format(dataHoje)}</span></p>
        <span class="icones-topo">
          <button type="button" class="olho" data-acao="ocultar" aria-pressed="${oculto}" aria-label="${oculto ? "Mostrar valores" : "Esconder valores"}">${icone(oculto ? "olhoFechado" : "olho")}</button>
          <button type="button" class="olho" data-nav="config" aria-label="Ajustes">${icone("ajustes")}</button>
        </span>
      </div>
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
      <p class="valor">${numero("pode", valor)}</p>
      <div class="linha-topo">
        <p class="proximo">${linha}</p>
        <button type="button" class="link pequeno" data-acao="conta" aria-expanded="${verConta}">${verConta ? "fechar" : "ver a conta"}</button>
      </div>
      ${seguidos >= 2 ? `<p class="sequencia">${icone("chama")} ${seguidos} dias dentro do combinado</p>` : ""}
      ${verConta ? contaHtml() : ""}
    </section>

    ${rapidos.length ? `
    <div class="rapidos" aria-label="Gasto rápido">
      ${rapidos.map((a, i) => `<button type="button" class="chip" data-rapido="${i}">${esc(a.nome)} <strong>${reais(a.dados.valor)}</strong></button>`).join("")}
    </div>` : ""}

    ${lembrar.length ? `
    <section class="lembrete${lembrar.some((c) => c.atrasado) ? " urgente" : ""}">
      <ul class="avisos">${lembrar.slice(0, 3).map((c, i) => `
        <li>
          <div class="aviso-linha">
            <button type="button" class="ir" data-ir="${i}">${icone(c.atrasado ? "alerta" : "relogio")} <b>${quando(c)}:</b> ${esc(c.nome)}</button>
            <strong>${reais(c.total ?? c.valor)}</strong>
            ${pagandoAviso === c.id ? "" : `<button type="button" class="paguei" data-paguei="${i}">paguei</button>`}
          </div>
          ${pagandoAviso === c.id ? perguntaHtml(c, i) : ""}
        </li>`).join("")}</ul>
      ${lembrar.length > 3 ? `<button type="button" class="link pequeno" data-nav="pagar">+ ${lembrar.length - 3} · ver todas</button>` : ""}
    </section>` : ""}

    ${limites.length ? `
    <section class="lembrete limites">
      <ul class="avisos">${limites.map((a) => `
        <li><button type="button" class="ir aviso-linha" data-ir-cat="${esc(a.categoria)}">
          <span>${icone("alerta")} ${esc(a.categoria)}</span>
          <span class="${a.passou ? "negativo" : ""}">${a.passou ? `passou ${reais(a.gasto - a.limite)}` : `${Math.round(a.uso * 100)}% do limite`}</span>
        </button></li>`).join("")}</ul>
    </section>` : ""}

    ${lembrarBackup ? `
    <section class="lembrete backup">
      <span>${icone("baixar")} Faz tempo sem backup.</span>
      <span><button type="button" class="link pequeno" data-acao="backup">baixar</button>
        <button type="button" class="link pequeno" data-acao="backup-depois">depois</button></span>
    </section>` : ""}

    <section class="bloco">
      <div class="linha-bloco"><span>Saldo</span>
        <span><strong>${numero("saldo", estado.saldo.valor)}</strong> <button type="button" class="link pequeno" data-abrir="ajustar">ajustar</button></span></div>
      <form class="inline" data-form="ajustar" hidden>
        <input name="valor" inputmode="decimal" value="${paraCampo(estado.saldo.valor)}" aria-label="Saldo do banco">
        <button class="primario">Salvar</button>
      </form>
      ${gastoHoje ? `<div class="linha-bloco"><span>Gastei hoje</span><strong>${reais(gastoHoje)}</strong></div>` : ""}
      ${reservaAlvo > 0 ? `
      <div class="linha-bloco"><span>Reserva</span><strong>${numero("reserva", estado.reserva ?? 0)} <small>de ${reais(reservaAlvo)}</small></strong></div>
      <div class="progresso">${barra("reserva", ((estado.reserva ?? 0) / reservaAlvo) * 100)}</div>` : ""}
    </section>

    ${deHoje.length ? `
    <section class="bloco">
      <h2>Hoje</h2>
      <ul class="lancamentos">${deHoje.map((l) => itemHtml(l, nomesCartoes)).join("")}</ul>
    </section>` : ""}

    ${devendo.length ? `
    <section class="bloco">
      <div class="linha-topo"><h2>Me devem</h2><strong>${numero("devem", totalDevem)}</strong></div>
      <ul class="lancamentos">${devendo.map((d) => `
        <li class="entrada">
          <span class="nome">${esc(d.pessoa)}<small>${esc(d.descricao)} · ${diaCurto.format(lerChave(d.data))}</small></span>
          <strong>${reais(d.valor)}</strong>
          <button type="button" class="paguei" data-recebi-divida="${esc(d.id)}">recebi</button>
          <button type="button" class="apagar" data-apagar-divida="${esc(d.id)}" aria-label="Apagar">×</button>
        </li>`).join("")}</ul>
    </section>` : ""}

    ${futuras.length ? `
    <section class="bloco">
      <div class="linha-topo"><h2>Vai entrar</h2><button type="button" class="link pequeno" data-nav="entrada">+ programar</button></div>
      <ul class="lancamentos">${futuras.map((e) => `
        <li class="entrada">
          <span class="nome">${esc(e.nome)}<small>${diaCurto.format(e.dataObj)}</small></span>
          <strong>+ ${reais(e.valor)}</strong>
          <button type="button" class="apagar" data-apagar-prog="${esc(e.id)}" aria-label="Apagar entrada programada">×</button>
        </li>`).join("")}</ul>
    </section>` : ""}

    ${mensagem ? `<p class="toast" role="status">${esc(mensagem)}${podeDesfazer ? ` <button type="button" class="desfazer" data-desfazer="${esc(podeDesfazer)}">desfazer</button>` : ""}</p>` : ""}`;

  if (mensagem) setTimeout(() => { const t = $(".toast", raiz); if (t) t.hidden = true; }, podeDesfazer ? 6000 : 2500);

  // ---------- interações ----------
  const salvarEAtualizar = (novo) => {
    if (novo.config) { config = novo.config; salvarConfig(config); }
    if (novo.estado) { estado = novo.estado; salvarEstado(estado); }
    mostrarInicio(raiz, irPara);
  };

  /** Abre a conta (aba Pagar) ou a fatura de um item, já destacado. */
  const irParaItem = (c) => {
    if (c.tipo === "fatura") { focar({ tipo: "fatura", k: `${c.cartaoId}:${c.venc}` }); return irPara("faturas"); }
    focar({ tipo: "item", id: c.id });
    irPara("contas");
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
      dados: { id: novoId(), tipo: "entrada", data: chave(dataHoje), valor: valorRecebido, descricao: c.nome, origem: k, criadoEm: new Date().toISOString() },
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
    if ((el = alvo("[data-editar]"))) { editar(el.dataset.editar, "inicio"); return irPara("lancar"); }
    if ((el = alvo("[data-ir]"))) return irParaItem(lembrar[Number(el.dataset.ir)]);
    if ((el = alvo("[data-ev]"))) return irParaItem(r.eventos[Number(el.dataset.ev)]);
    if (alvo("[data-ir-dia]")) { focar({ tipo: "dia", data: chave(r.ate) }); return irPara("futuro"); }
    if ((el = alvo("[data-ir-cat]"))) { focar({ tipo: "categoria", cat: el.dataset.irCat }); return irPara("gastos"); }
    if ((el = alvo("[data-paguei]"))) { pagandoAviso = lembrar[Number(el.dataset.paguei)].id; return mostrarInicio(raiz, irPara); }
    if ((el = alvo("[data-pagar]"))) {
      pagandoAviso = null;
      const novo = responder({ botao: el, itens: lembrar, config, estado, hoje: dataHoje });
      if (!novo) return mostrarInicio(raiz, irPara);
      avisar("Pago ✓");
      return salvarEAtualizar({ estado: novo.estado });
    }
    if (alvo('[data-acao="ocultar"]')) {
      // Esconder valores: fica lembrado no aparelho (vale para todas as abas).
      const esconder = !document.body.hasAttribute("data-ocultar");
      document.body.toggleAttribute("data-ocultar", esconder);
      localStorage.setItem("dindin.ocultar", esconder ? "1" : "");
      return mostrarInicio(raiz, irPara);
    }
    if ((el = alvo("[data-rapido]"))) {
      // Um toque = lança igual ao de sempre, com a data de hoje. Dá para desfazer no aviso.
      const a = rapidos[Number(el.dataset.rapido)];
      const id = novoId();
      const est = adicionarLancamento({ config, estado, dados: { ...a.dados, id, data: chave(dataHoje), criadoEm: new Date().toISOString() } });
      avisar(`${a.nome} ${reais(a.dados.valor)} lançado ✓`, id);
      return salvarEAtualizar({ estado: est });
    }
    if ((el = alvo("[data-desfazer]"))) {
      return salvarEAtualizar({ estado: removerLancamento({ estado, id: el.dataset.desfazer }) });
    }
    if (alvo('[data-acao="backup"]')) return baixarBackup().then(() => mostrarInicio(raiz, irPara));
    if (alvo('[data-acao="backup-depois"]')) {
      return salvarEAtualizar({ estado: { ...estado, backupAdiado: chave(dataHoje) } });
    }
    if (alvo('[data-acao="conta"]')) { verConta = !verConta; return mostrarInicio(raiz, irPara); }
    if ((el = alvo("[data-apagar]"))) {
      return doisToques(el, () => salvarEAtualizar({ estado: removerLancamento({ estado, id: el.dataset.apagar }) }));
    }
    if ((el = alvo("[data-recebi-divida]"))) {
      const d = devendo.find((x) => x.id === el.dataset.recebiDivida);
      avisar(`${d.pessoa} pagou ${reais(d.valor)} ✓`);
      return salvarEAtualizar({ estado: receberDivida({ estado, id: d.id, hoje: dataHoje, novoId }) });
    }
    if ((el = alvo("[data-apagar-divida]"))) {
      return doisToques(el, () => salvarEAtualizar({ estado: apagarDivida({ estado, id: el.dataset.apagarDivida }) }));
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
    if ((el = alvo("[data-abrir]"))) {
      const form = $(`[data-form="${el.dataset.abrir}"]`, raiz);
      form.hidden = !form.hidden;
      if (!form.hidden) $("input", form).focus();
    }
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
      if (v == null) return;
      if (!pendentes.length) return salvarEAtualizar({ estado: ajustarSaldo({ estado, valor: v, hoje: dataHoje }) });
      // Tem pagamento sem confirmar: pergunta o que já está nesse saldo antes de salvar.
      e.target.dataset.form = "ajustar-recebidos";
      e.target.dataset.valor = v;
      e.target.className = "ajuste-recebidos";
      e.target.innerHTML = `
        <p>Nesse saldo de <strong>${reais(v)}</strong> já entrou:</p>
        ${pendentes.map((x, i) => `
        <label class="check"><input type="checkbox" data-pend="${i}"${x.marcado ? " checked" : ""}>
          <span>${esc(x.nome)} <small>${x.antes ? "previsto para " : ""}${diaCurto.format(x.data)}</small></span>
          <strong>${reais(x.valor)}</strong></label>`).join("")}
        <button class="primario">Salvar</button>`;
      return;
    }
    if (form === "ajustar-recebidos") {
      const marcados = $$("[data-pend]", e.target).filter((c) => c.checked).map((c) => pendentes[Number(c.dataset.pend)]);
      return salvarEAtualizar({ estado: ajustarComRecebidos({
        estado, valor: Number(e.target.dataset.valor), hoje: dataHoje, novoId,
        pagamentos: marcados.filter((x) => x.tipo === "pagamento").map((x) => x.p),
        programadas: marcados.filter((x) => x.tipo === "programada").map((x) => x.e),
      }) });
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
