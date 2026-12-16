// inicio.js — a tela principal: "você pode gastar hoje".

import { carregar, salvarConfig, salvarEstado } from "./armazenamento.js";
import { hoje, chave, lerChave, proximoPagamento, pagamentoAtual } from "./datas.js";
import { calcularDia } from "./calculo.js";
import { listarCompromissos, totalPendente } from "./compromissos.js";
import { marcarPago, desmarcarPago, receber, ajustarSaldo, chaveRecebimento } from "./acoes.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { esc, $, diaExtenso, diaCurto } from "./ui.js";

let escondidos = new Set(); // "ainda não caiu" — some até a próxima vez que abrir o app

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
    gastoHoje: 0, // Etapa 3: soma dos gastos lançados hoje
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
    </section>

    ${reservaAlvo > 0 ? `
    <section class="bloco">
      <div class="linha-bloco"><span>Reserva de emergência</span><strong>${reais(estado.reserva)} de ${reais(reservaAlvo)}</strong></div>
      <div class="progresso"><span style="width:${Math.min(100, (estado.reserva / reservaAlvo) * 100)}%"></span></div>
      ${estado.reserva >= reservaAlvo ? '<p class="pequeno">🎉 Reserva completa! Agora pode investir.</p>' : ""}
    </section>` : ""}

    <p class="periodo">${atual ? `Período do ${esc(atual.regra.nome)} (desde ${diaCurto.format(atual.data)})` : ""}</p>`;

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
    if (e.target.closest('[data-nav="config"]')) return irPara("config");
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
