// configuracao.js — as duas telas que editam a configuração:
//   mostrarAssistente() → primeiro acesso, uma seção por vez
//   mostrarConfiguracoes() → Ajustes: menu por assunto, um assunto por vez

import { SECOES, ligarEventos, CATEGORIAS_PADRAO } from "./secoes.js";
import { reais } from "./dinheiro.js";
import { icone } from "./icones.js";
import { carregar, salvarConfig, salvarEstado, importar, apagarTudo, baixarBackup } from "./armazenamento.js";
import { hoje, chave, pagamentoAtual } from "./datas.js";
import { chaveRecebimento, marcarPago } from "./acoes.js";
import { itensAPagar } from "./projecao.js";
import { esc, $, $$, diaCurto } from "./ui.js";
import { travaLigada, ligarTrava, desligarTrava, temBiometria } from "./trava.js";
import { TEMAS, temaEscolhido, escolherTema } from "./tema.js";
import { baixarCsv } from "./planilha.js";
import { lerExtrato, conferir, desdeQueUsa } from "./extrato.js";
import { preencher } from "./lancar.js";

// Na configuração inicial só o essencial; o resto fica em Ajustes.
const PASSOS = SECOES.filter((s) => !s.soAjustes);

function secaoHtml(s, rascunho) {
  return `
  <section class="secao" data-secao="${s.id}">
    <h2>${esc(s.titulo)}${s.obrigatoria ? "" : ' <small class="opcional">opcional</small>'}</h2>
    <p class="ajuda">${esc(s.ajuda)}</p>
    ${s.html(rascunho)}
  </section>`;
}

function lerSecao(s, raiz, rascunho) {
  return s.ler($(`[data-secao="${s.id}"]`, raiz), rascunho);
}

/** Grava o rascunho. O saldo digitado ganha a data de hoje. */
function gravar(rascunho, { primeiraVez }) {
  const dataHoje = hoje();
  if (rascunho.saldoInformado != null) {
    rascunho.estado.saldo = { valor: rascunho.saldoInformado, em: chave(dataHoje) };
  }
  if (primeiraVez) {
    // O saldo informado já inclui o pagamento que abriu o período atual:
    // marcamos como recebido para o app não perguntar "caiu?" e somar de novo.
    const atual = pagamentoAtual(rascunho.config.pagamentos, dataHoje);
    if (atual) rascunho.estado.recebidos[chaveRecebimento(atual)] = { valor: 0, em: chave(dataHoje), naConfiguracao: true };
    rascunho.estado.usaDesde ??= chave(dataHoje); // contas de antes disso nunca ficam "atrasadas"
  }
  salvarConfig(rascunho.config);
  salvarEstado(rascunho.estado);
}

// ---------- primeiro acesso ----------

export function mostrarAssistente(raiz, aoTerminar) {
  const { estado } = carregar();
  const rascunho = { config: { pagamentos: [] }, estado, primeiraVez: true };
  let passo = 0;

  function desenhar(erro = "") {
    const s = PASSOS[passo];
    const ultimo = passo === PASSOS.length - 1;
    raiz.innerHTML = `
      <header class="topo"><p class="saudacao">Configuração inicial · ${passo + 1} de ${PASSOS.length}</p>
        <div class="progresso"><span style="width:${((passo + 1) / PASSOS.length) * 100}%"></span></div></header>
      ${passo === 0 ? '<p class="boasvindas">Oi! Vamos montar o seu dindin. Tudo o que você digitar fica <strong>só neste aparelho</strong>.</p>' : ""}
      <form class="form" novalidate>
        ${secaoHtml(s, rascunho)}
        ${erro ? `<p class="erro" role="alert">${esc(erro)}</p>` : ""}
        <div class="botoes">
          ${passo > 0 ? '<button type="button" class="secundario" data-nav="voltar">Voltar</button>' : "<span></span>"}
          ${!s.obrigatoria && !ultimo ? '<button type="button" class="link" data-nav="pular">Pular</button>' : ""}
          <button type="submit" class="primario">${ultimo ? "Começar" : "Próximo"}</button>
        </div>
      </form>
      ${passo === 0 ? `
      <section class="secao restaurar">
        <h2>Já usava o dindin?</h2>
        <p class="ajuda">Reinstalou ou trocou de celular? Restaure o backup (o arquivo <strong>dindin-backup-….json</strong> que você baixou em Ajustes) e pule toda a configuração.</p>
        <label class="botao secundario">Restaurar backup<input type="file" accept="application/json,.json" data-restaurar hidden></label>
        <p class="erro" data-erro-backup hidden></p>
      </section>` : ""}`;
    // No 1º passo não abre o teclado sozinho: assim o "Restaurar backup" fica à vista.
    if (passo > 0) $("input, select, textarea", raiz)?.focus();
  }

  ligarEventos(raiz, rascunho);
  raiz.onclick = (e) => {
    const nav = e.target.closest("[data-nav]")?.dataset.nav;
    if (nav === "voltar") { passo--; desenhar(); }
    if (nav === "pular") { passo++; desenhar(); }
  };
  // Restaurar backup direto na configuração inicial: grava tudo e vai para a tela principal.
  raiz.onchange = async (e) => {
    if (!("restaurar" in e.target.dataset) || !e.target.files[0]) return;
    try {
      importar(JSON.parse(await e.target.files[0].text()));
      aoTerminar();
    } catch (erro) {
      const caixa = $("[data-erro-backup]", raiz);
      caixa.textContent = erro.message.startsWith("Esse") ? erro.message : "Não consegui ler esse arquivo.";
      caixa.hidden = false;
    }
  };
  raiz.onsubmit = (e) => {
    e.preventDefault();
    const erro = lerSecao(PASSOS[passo], raiz, rascunho);
    if (erro) return desenhar(erro);
    if (passo < PASSOS.length - 1) { passo++; return desenhar(); }
    gravar(rascunho, { primeiraVez: true });
    perguntarJaPagas(raiz, aoTerminar);
  };
  desenhar();
}

/** Último passo da configuração inicial: o que venceu entre o último pagamento e hoje
 *  provavelmente já foi pago (e já saiu do saldo digitado). Pergunta em vez de chamar
 *  de "atrasada". Marcadas = pagas sem mexer no saldo. */
function perguntarJaPagas(raiz, aoTerminar) {
  const { config, estado } = carregar();
  const h = hoje();
  const itens = itensAPagar({ config, estado, hoje: h, ate: h }).filter((i) => i.atrasado && !i.pago);
  if (!itens.length) return aoTerminar();

  raiz.onclick = null;
  raiz.onchange = null;
  raiz.innerHTML = `
    <header class="topo"><p class="saudacao">Configuração inicial · último passo</p></header>
    <form class="form" novalidate>
      <section class="secao">
        <h2>Já pagou estas?</h2>
        <p class="ajuda">Venceram antes de hoje. Deixe marcadas as que já saíram da conta.</p>
        <ul class="compromissos">
          ${itens.map((i, n) => `
          <li><label><input type="checkbox" data-pago="${n}" checked>
            <span class="nome">${esc(i.nome)}</span>
            <small>${["reserva", "investir", "objetivo"].includes(i.tipo) ? "" : diaCurto.format(i.original)}</small>
            <strong>${reais(i.total ?? i.valor)}</strong></label></li>`).join("")}
        </ul>
      </section>
      <div class="botoes"><button type="submit" class="primario">Começar</button></div>
    </form>`;

  raiz.onsubmit = (e) => {
    e.preventDefault();
    let r = { config, estado };
    for (const caixa of $$("[data-pago]", raiz)) {
      if (!caixa.checked) continue;
      const item = itens[Number(caixa.dataset.pago)];
      const { reserva, investido } = r.estado;
      r = marcarPago({ ...r, item, hoje: h, descontar: false });
      // O que já estava guardado entrou no "quanto já tem na reserva": não soma de novo.
      r.estado.reserva = reserva;
      r.estado.investido = investido;
    }
    salvarEstado(r.estado);
    aoTerminar();
  };
}

// ---------- tela Ajustes ----------
// #config        → menu: uma linha por assunto, com um resumo curtinho
// #config/<id>   → só aquele assunto, com Salvar
// (o # muda junto: o "voltar" do celular volta para o menu)

let salvoAgora = ""; // mostra "Salvo ✓" no menu logo depois de salvar

const GRUPOS = [
  { titulo: "Dinheiro", itens: [
    ["pagamentos", "carteira", "Pagamentos"],
    ["saldo", "banco", "Saldo"],
    ["metas", "alvo", "Guardar e investir"],
    ["objetivos", "bandeira", "Objetivos"],
    ["extrato", "lupa", "Conferir extrato"],
  ] },
  { titulo: "Contas e cartões", itens: [
    ["cartoes", "cartao", "Cartões"],
    ["contasFixas", "documento", "Contas fixas"],
    ["assinaturas", "repetir", "Assinaturas"],
  ] },
  { titulo: "App", itens: [
    ["nome", "pessoa", "Seu nome"],
    ["tema", "sol", "Aparência"],
    ["categorias", "etiqueta", "Categorias"],
    ["backup", "baixar", "Backup e planilha"],
    ["trava", "cadeado", "Bloqueio com Face ID"],
  ] },
];

const nomes = (lista) => (lista ?? []).map((x) => x.nome).join(", ");
const curta = (k) => k ? k.split("-").reverse().slice(0, 2).join("/") : "";

function resumo(id, config, estado) {
  const contas = config.contasFixas ?? [];
  const m = config.metas ?? {};
  return {
    pagamentos: nomes(config.pagamentos),
    saldo: estado.saldo?.em ? `${reais(estado.saldo.valor)} em ${curta(estado.saldo.em)}` : "",
    metas: m.guardar || m.investir ? `${reais((m.guardar ?? 0) + (m.investir ?? 0))}/mês${m.pagamentoId && (config.pagamentos ?? []).some((p) => p.id === m.pagamentoId) ? "" : " · não está separando"}` : "desligado",
    cartoes: nomes(config.cartoes) || "nenhum",
    contasFixas: contas.length ? `${contas.length} · ${reais(contas.reduce((t, c) => t + (c.valor ?? 0), 0))}/mês` : "nenhuma",
    objetivos: nomes(config.objetivos) || "nenhum",
    assinaturas: (config.assinaturas ?? []).length ? `${config.assinaturas.length} · ${reais(config.assinaturas.reduce((t, a) => t + a.valor, 0))}/mês` : "nenhuma",
    nome: config.nome || "",
    categorias: `${(config.categorias ?? CATEGORIAS_PADRAO).length}`,
    backup: estado.ultimoBackup ? `último ${curta(estado.ultimoBackup)}` : "nunca feito",
    trava: travaLigada() ? "ligado" : "desligado",
    tema: TEMAS[temaEscolhido()],
    extrato: "",
  }[id];
}

export function mostrarConfiguracoes(raiz, aoSair) {
  const aberta = location.hash.split("/")[1];
  if (aberta === "backup") return telaBackup(raiz);
  if (aberta === "trava") return telaTrava(raiz);
  if (aberta === "tema") return telaTema(raiz);
  if (aberta === "extrato") return telaExtrato(raiz);
  const secao = SECOES.find((s) => s.id === aberta);
  if (secao) return telaSecao(raiz, secao);
  telaMenu(raiz);
}

function telaMenu(raiz) {
  const { config, estado } = carregar();
  const aviso = salvoAgora;
  salvoAgora = "";
  raiz.innerHTML = `
    <header class="topo"><h1 class="titulo-tela">Ajustes</h1></header>
    ${aviso ? `<p class="toast" role="status">${esc(aviso)}</p>` : ""}
    ${GRUPOS.map((g) => `
      <h2 class="grupo-titulo">${g.titulo}</h2>
      <nav class="menu">
        ${g.itens.map(([id, ic, titulo]) => `
          <a href="#config/${id}" class="menu-item">
            <span class="menu-icone">${icone(ic)}</span>
            <span class="menu-nome">${titulo}</span>
            <small class="menu-resumo${["saldo", "metas", "contasFixas", "assinaturas"].includes(id) ? " valor-oculto" : ""}">${esc(resumo(id, config, estado))}</small>
            <span class="seta" aria-hidden="true">›</span>
          </a>`).join("")}
      </nav>`).join("")}
    <button type="button" class="link apagar-tudo" data-nav="apagar">Apagar tudo deste aparelho</button>`;

  if (aviso) setTimeout(() => { const t = $(".toast", raiz); if (t) t.hidden = true; }, 2500);

  raiz.onclick = (e) => {
    if (e.target.closest("[data-nav]")?.dataset.nav !== "apagar") return;
    if (confirm("Apagar TODOS os dados do dindin deste aparelho? Só dá para recuperar com um backup.")) {
      apagarTudo();
      location.hash = "";
      location.reload();
    }
  };
}

function cabecalho(titulo) {
  return `<header class="topo voltar-topo">
    <a href="#config" class="voltar" aria-label="Voltar para Ajustes">‹</a>
    <h1 class="titulo-tela">${esc(titulo)}</h1></header>`;
}

function telaSecao(raiz, s) {
  const { config, estado } = carregar();
  const rascunho = { config: structuredClone(config), estado: structuredClone(estado) };
  const titulo = GRUPOS.flatMap((g) => g.itens).find(([id]) => id === s.id)?.[2] ?? s.titulo;

  raiz.innerHTML = `
    ${cabecalho(titulo)}
    <form class="form" novalidate>
      <section class="secao" data-secao="${s.id}">
        <details class="dica"><summary>${icone("info")} como funciona</summary><p class="ajuda">${esc(s.ajuda)}</p></details>
        ${s.html(rascunho)}
      </section>
      <p class="erro" role="alert" hidden></p>
      <div class="botoes fixos"><button type="submit" class="primario">Salvar</button></div>
    </form>`;

  ligarEventos(raiz, rascunho);

  raiz.onsubmit = (e) => {
    e.preventDefault();
    const campoSaldo = $('[name="saldo"]', raiz);
    const erro = lerSecao(s, raiz, rascunho);
    if (erro) {
      const caixa = $(".erro", raiz);
      caixa.textContent = erro;
      caixa.hidden = false;
      caixa.scrollIntoView({ block: "center" });
      return;
    }
    // Só regrava o saldo (com a data de hoje) se a pessoa mudou o número.
    if (campoSaldo && campoSaldo.value === campoSaldo.defaultValue) rascunho.saldoInformado = null;
    gravar(rascunho, { primeiraVez: false });
    salvoAgora = "Salvo ✓";
    location.hash = "#config";
  };
}

/** Arquivo do banco: tenta UTF-8; se não for, lê como Windows-1252 (comum em banco BR). */
async function lerTexto(arquivo) {
  const bytes = await arquivo.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

function telaExtrato(raiz) {
  const { estado } = carregar();
  raiz.innerHTML = `
    ${cabecalho("Conferir extrato")}
    <section class="secao">
      <p class="ajuda">Exporte o extrato da conta no app do banco (arquivo <strong>OFX</strong> ou <strong>CSV</strong>) e escolha aqui.
        Aparece o que saiu ou entrou e ainda não está no dindin. O arquivo é lido só neste celular.</p>
      <label class="botao secundario">Escolher arquivo<input type="file" accept=".ofx,.csv,.txt,text/csv" data-extrato hidden></label>
      <div class="resultado-extrato"></div>
    </section>`;
  let faltam = [];
  const caixa = $(".resultado-extrato", raiz);
  raiz.onchange = async (e) => {
    const arquivo = e.target.files?.[0];
    if (!("extrato" in e.target.dataset) || !arquivo) return;
    const todas = desdeQueUsa(lerExtrato(await lerTexto(arquivo), arquivo.name), estado);
    if (!todas.length) { caixa.innerHTML = '<p class="erro">Não achei movimentos nesse arquivo (ou são de antes de você usar o app).</p>'; return; }
    faltam = conferir({ estado, transacoes: todas });
    caixa.innerHTML = !faltam.length ? `<p class="positivo">Tudo certo: os ${todas.length} movimentos do extrato estão no app ✓</p>` : `
      <p class="pequeno apagado">${faltam.length} de ${todas.length} movimentos não estão no app:</p>
      <ul class="lancamentos">${faltam.map((t, i) => `
        <li class="${t.valor > 0 ? "entrada" : "gasto"}">
          <span class="nome">${esc(t.descricao || (t.valor > 0 ? "Entrada" : "Saída"))}<small>${curta(t.data)}</small></span>
          <strong>${t.valor > 0 ? "+ " : ""}${reais(Math.abs(t.valor))}</strong>
          <button type="button" class="paguei" data-lancar-extrato="${i}">lançar</button>
        </li>`).join("")}</ul>`;
  };
  raiz.onclick = (e) => {
    const b = e.target.closest("[data-lancar-extrato]");
    if (!b) return;
    const t = faltam[Number(b.dataset.lancarExtrato)];
    preencher({ tipo: t.valor > 0 ? "entrada" : "gasto", valor: Math.abs(t.valor), data: t.data, descricao: t.descricao });
    location.hash = "#lancar";
  };
}

/** Aparência: troca na hora, sem botão de salvar. */
function telaTema(raiz) {
  const atual = temaEscolhido();
  raiz.innerHTML = `
    ${cabecalho("Aparência")}
    <section class="secao">
      <fieldset class="segmentado largo" aria-label="Aparência">
        ${Object.entries(TEMAS).map(([id, nome]) => `
        <label><input type="radio" name="tema" value="${id}"${id === atual ? " checked" : ""}><span>${nome}</span></label>`).join("")}
      </fieldset>
      <p class="ajuda">Automático segue o iPhone: claro de dia, escuro à noite (se ele estiver assim).</p>
    </section>`;
  raiz.onchange = (e) => { if (e.target.name === "tema") escolherTema(e.target.value); };
}

async function telaTrava(raiz) {
  const ligada = travaLigada();
  const pode = await temBiometria();
  raiz.innerHTML = `
    ${cabecalho("Bloqueio com Face ID")}
    <section class="secao">
      <p class="ajuda">${ligada ? "Ligado: o app pede o Face ID ao abrir e quando você volta depois de um tempo." :
        "O app pede o Face ID (ou o código do iPhone) ao abrir. Protege de uma olhadinha de quem pegar o seu celular."}</p>
      ${pode || ligada ? `<button type="button" class="primario" data-nav="trava">${ligada ? "Desligar" : "Ligar"}</button>`
        : '<p class="erro">Este aparelho não tem Face ID ou digital disponível para o app.</p>'}
      <p class="erro aviso-trava" hidden></p>
    </section>`;
  raiz.onclick = async (e) => {
    if (e.target.closest("[data-nav]")?.dataset.nav !== "trava") return;
    if (ligada) { desligarTrava(); salvoAgora = "Bloqueio desligado"; location.hash = "#config"; return; }
    try {
      await ligarTrava();
      salvoAgora = "Bloqueio ligado ✓";
      location.hash = "#config";
    } catch {
      const aviso = $(".aviso-trava", raiz);
      aviso.textContent = "Não deu para ligar. Tente de novo.";
      aviso.hidden = false;
    }
  };
}

function telaBackup(raiz) {
  const { estado } = carregar();
  raiz.innerHTML = `
    ${cabecalho("Backup e planilha")}
    <section class="secao">
      <p class="ajuda">Seus dados ficam só neste aparelho. ${estado.ultimoBackup ? `Último backup: ${curta(estado.ultimoBackup)}.` : "Você ainda não fez nenhum."}
        No iPhone, escolha <strong>Salvar em Arquivos → iCloud Drive</strong>: assim o backup fica na nuvem.</p>
      <button type="button" class="primario" data-nav="exportar">Fazer backup</button>
      <label class="botao secundario">Restaurar backup<input type="file" accept="application/json,.json" data-nav="importar" hidden></label>
      <p class="erro aviso-backup" hidden></p>
    </section>
    <section class="secao">
      <p class="ajuda">Todos os lançamentos numa planilha (abre no Excel, Numbers ou Google Planilhas).</p>
      <button type="button" class="secundario" data-nav="planilha">Exportar planilha</button>
    </section>`;

  raiz.onclick = async (e) => {
    if (e.target.closest("[data-nav]")?.dataset.nav === "planilha") {
      const { config, estado: est } = carregar();
      if (await baixarCsv({ config, estado: est, hoje: new Date().toLocaleDateString("sv-SE") })) { salvoAgora = "Planilha exportada ✓"; location.hash = "#config"; }
      return;
    }
    if (e.target.closest("[data-nav]")?.dataset.nav !== "exportar") return;
    if (!(await baixarBackup())) return; // cancelou
    salvoAgora = "Backup feito ✓";
    location.hash = "#config";
  };

  raiz.onchange = async (e) => {
    if (e.target.dataset.nav !== "importar" || !e.target.files[0]) return;
    const aviso = $(".aviso-backup", raiz);
    try {
      importar(JSON.parse(await e.target.files[0].text()));
      salvoAgora = "Backup restaurado ✓";
      location.hash = "#config";
    } catch (erro) {
      aviso.textContent = erro.message.startsWith("Esse") ? erro.message : "Não consegui ler esse arquivo.";
      aviso.hidden = false;
    }
  };
}
