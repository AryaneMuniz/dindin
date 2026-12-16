// inicio.js — a tela principal: "você pode gastar hoje".

import { carregar, salvarConfig, salvarEstado } from "./armazenamento.js";
import { hoje, chave, lerChave, proximoPagamento, pagamentoAtual } from "./datas.js";
import { calcularDia } from "./calculo.js";
import { listarCompromissos, totalPendente } from "./compromissos.js";
import { marcarPago, desmarcarPago, receber, ajustarSaldo, chaveRecebimento } from "./acoes.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { gastoDoDia, parcelasFuturas, removerLancamento } from "./lancamentos.js";
import { itemHtml } from "./gastos.js";
import { esc, $, diaExtenso, diaCurto } from "./ui.js";

let escondidos = new Set(); // "ainda não caiu" — some até a próxima vez que abrir o app
let aviso = ""; // mensagem rápida ("R$ 30 lançado ✓") mostrada na próxima vez que a tela abrir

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
  const r = calcularDia({
    hoje: dataHoje,
    dataProximoPagamento: proximo.data,
    saldo: estado.saldo.valor,
    gastoHoje: gastoDoDia({ config, estado, hoje: dataHoje }),
    compromissos: totalPendente(compromissos),
  });

  // Pagamento do período atual ainda não confirmado → pergunta "caiu?"
  const chaveAtual = atual ? chaveRecebimento(atual) : null;
  const perguntarRecebido = atual && !estado.recebidos[chaveAtual] && !escondidos.has(chaveAtual);

  let rotulo, valor, situacao;
  if (r.noVermelho) {
    [rotulo, valor, situacao] = ["Até o próximo pagamento, faltam", reais(-r.livre), "vermelho"];
  } else if (r.estourou) {
    [rotulo, valor, situacao] = ["Hoje você passou do combinado em", reais(-r.restaHoje), "estourou"];
  } else {
    [rotulo, valor, situacao] = ["Você pode gastar hoje", reais(r.restaHoje), "ok"];
  }
  const plural = r.dias === 1 ? "dia" : "dias";
  const reservaAlvo = config.metas?.reservaAlvo ?? 0;
  const deHoje = estado.lancamentos.filter((l) => l.data === chave(dataHoje)).reverse();
  const futuras = parcelasFuturas({ config, estado, hoje: dataHoje });
  const nomesCartoes = new Map((config.cartoes ?? []).map((c) => [c.id, c.nome]));
  const mensagem = aviso;
  aviso = "";

  raiz.innerHTML = `
    <header class="topo linha-topo">
      <div><p class="saudacao">Oi${config.nome ? `, ${esc(config.nome)}` : ""}!</p>
        <h1 class="hoje">${diaExtenso.format(dataHoje)}</h1></div>
      <button type="button" class="icone" data-nav="config" aria-label="Configurações">⚙️</button>
    </header>

    ${perguntarRecebido ? `
    <section class="aviso-pagamento">
      <p>Caiu o <strong>${esc(atual.regra.nome)}</strong> (${diaCurto.format(atual.data)})?</p>
      <div class="botoes">
        <button type="button" class="primario" data-acao="recebi">Sim, ${reais(atual.regra.valor)}</button>
        <button type="button" class="secundario" data-acao="outro-valor">Outro valor</button>
        <button type="button" class="link" data-acao="ainda-nao">Ainda não</button>
      </div>
      <form class="inline" data-form="outro-valor" hidden>
        <input name="valor" inputmode="decimal" placeholder="0,00" value="${paraCampo(atual.regra.valor)}">
        <button class="primario">Confirmar</button>
      </form>
    </section>` : ""}

    <section class="cartao" data-estado="${situacao}" aria-live="polite">
      <p class="rotulo">${rotulo}</p>
      <p class="valor">${valor}</p>
      <p class="proximo">${esc(proximo.regra.nome)} cai em ${diaCurto.format(proximo.data)} · faltam ${r.dias} ${plural}
        <button type="button" class="link pequeno" data-acao="outro-dia">caiu em outro dia?</button></p>
      <form class="inline" data-form="outro-dia" hidden>
        <input name="data" type="date" value="${chave(proximo.data)}">
        <button class="primario">Salvar</button>
      </form>
    </section>

    <section class="bloco">
      <div class="linha-bloco"><span>Saldo na conta</span><strong>${reais(estado.saldo.valor)}</strong></div>
      <p class="pequeno apagado">Atualizado em ${estado.saldo.em ? diaCurto.format(lerChave(estado.saldo.em)) : "—"}
        · <button type="button" class="link pequeno" data-acao="ajustar">ajustar saldo</button></p>
      <form class="inline" data-form="ajustar" hidden>
        <input name="valor" inputmode="decimal" value="${paraCampo(estado.saldo.valor)}">
        <button class="primario">Salvar</button>
      </form>
      <div class="linha-bloco"><span>Reservado (abaixo)</span><strong>− ${reais(totalPendente(compromissos))}</strong></div>
      <div class="linha-bloco"><span>Livre até o pagamento</span><strong>${reais(r.livre)}</strong></div>
      <div class="linha-bloco"><span>Valor por dia</span><strong>${reais(Math.max(0, r.porDia))}</strong></div>
      <div class="linha-bloco"><span>Já gastei hoje</span><strong>${reais(gastoDoDia({ config, estado, hoje: dataHoje }))}</strong></div>
    </section>

    <section class="bloco">
      <div class="linha-topo"><h2>Hoje</h2><button type="button" class="link pequeno" data-nav="gastos">ver gastos do mês →</button></div>
      ${deHoje.length ? `<ul class="lancamentos">${deHoje.map((l) => itemHtml(l, nomesCartoes)).join("")}</ul>`
        : '<p class="apagado pequeno">Nada lançado hoje. Toque em <strong>+ Gastei</strong> quando gastar.</p>'}
    </section>

    <section class="bloco">
      <h2>Até o próximo pagamento</h2>
      ${compromissos.length === 0 ? '<p class="apagado pequeno">Nada reservado. Cadastre contas, cartões e metas nas configurações.</p>' : ""}
      <ul class="compromissos">
        ${compromissos.map((c, i) => `
        <li class="${c.pago ? "pago" : ""}">
          <label><input type="checkbox" data-item="${i}"${c.pago ? " checked" : ""}>
            <span class="nome">${esc(c.nome)}<small>${c.tipo === "reserva" || c.tipo === "investir" ? "separar" : `vence ${diaCurto.format(c.data)}`}</small></span>
            <strong>${reais(c.valor)}</strong></label>
        </li>`).join("")}
      </ul>
      ${compromissos.length ? '<p class="pequeno apagado">Marque quando pagar ou separar: o valor sai do saldo e da lista ao mesmo tempo, então o "pode gastar" não muda.</p>' : ""}
      ${futuras > 0 ? `<div class="linha-bloco pequeno"><span>Parcelas em faturas futuras</span><strong>${reais(futuras)}</strong></div>` : ""}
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
  const abrir = (nome) => {
    const form = $(`[data-form="${nome}"]`, raiz);
    form.hidden = !form.hidden;
    if (!form.hidden) $("input", form).focus();
  };

  raiz.onclick = (e) => {
    const nav = e.target.closest("[data-nav]")?.dataset.nav;
    if (nav) return irPara(nav);
    const apagar = e.target.closest("[data-apagar]");
    if (apagar) {
      // 1º toque arma, 2º toque (em até 3 s) apaga — sem janela de confirmação.
      if (apagar.dataset.armado !== "1") {
        apagar.dataset.armado = "1";
        apagar.textContent = "Apagar?";
        setTimeout(() => { apagar.dataset.armado = ""; apagar.textContent = "×"; }, 3000);
        return;
      }
      return salvarEAtualizar({ estado: removerLancamento({ estado, id: apagar.dataset.apagar }) });
    }
    const acao = e.target.closest("[data-acao]")?.dataset.acao;
    if (acao === "recebi") salvarEAtualizar({ estado: receber({ estado, pagamento: atual, valor: atual.regra.valor, hoje: dataHoje }) });
    if (acao === "ainda-nao") { escondidos.add(chaveAtual); mostrarInicio(raiz, irPara); }
    if (acao === "outro-valor" || acao === "outro-dia" || acao === "ajustar") abrir(acao);
  };

  raiz.onchange = (e) => {
    const i = e.target.dataset.item;
    if (i === undefined) return;
    const item = compromissos[Number(i)];
    const acao = e.target.checked ? marcarPago : desmarcarPago;
    salvarEAtualizar(acao({ config, estado, item, hoje: dataHoje }));
  };

  raiz.onsubmit = (e) => {
    e.preventDefault();
    const form = e.target.dataset.form;
    const campo = $("input", e.target).value;
    if (form === "outro-valor") {
      const valor = paraCentavos(campo);
      if (valor != null) salvarEAtualizar({ estado: receber({ estado, pagamento: atual, valor, hoje: dataHoje }) });
    }
    if (form === "ajustar") {
      const valor = paraCentavos(campo);
      if (valor != null) salvarEAtualizar({ estado: ajustarSaldo({ estado, valor, hoje: dataHoje }) });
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
