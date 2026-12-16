// configuracao.js — as duas telas que editam a configuração:
//   mostrarAssistente() → primeiro acesso, uma seção por vez
//   mostrarConfiguracoes() → tudo junto, para mudar depois

import { SECOES, ligarEventos } from "./secoes.js";
import { carregar, salvarConfig, salvarEstado, exportar, importar, apagarTudo } from "./armazenamento.js";
import { hoje, chave, pagamentoAtual } from "./datas.js";
import { chaveRecebimento } from "./acoes.js";
import { esc, $ } from "./ui.js";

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
  }
  salvarConfig(rascunho.config);
  salvarEstado(rascunho.estado);
}

// ---------- primeiro acesso ----------

export function mostrarAssistente(raiz, aoTerminar) {
  const { estado } = carregar();
  const rascunho = { config: { pagamentos: [] }, estado };
  let passo = 0;

  function desenhar(erro = "") {
    const s = SECOES[passo];
    const ultimo = passo === SECOES.length - 1;
    raiz.innerHTML = `
      <header class="topo"><p class="saudacao">Configuração inicial · ${passo + 1} de ${SECOES.length}</p>
        <div class="progresso"><span style="width:${((passo + 1) / SECOES.length) * 100}%"></span></div></header>
      ${passo === 0 ? '<p class="boasvindas">Oi! Vamos montar o seu dindin. Tudo o que você digitar fica <strong>só neste aparelho</strong>.</p>' : ""}
      <form class="form" novalidate>
        ${secaoHtml(s, rascunho)}
        ${erro ? `<p class="erro" role="alert">${esc(erro)}</p>` : ""}
        <div class="botoes">
          ${passo > 0 ? '<button type="button" class="secundario" data-nav="voltar">Voltar</button>' : "<span></span>"}
          ${!s.obrigatoria && !ultimo ? '<button type="button" class="link" data-nav="pular">Pular</button>' : ""}
          <button type="submit" class="primario">${ultimo ? "Começar ✨" : "Próximo"}</button>
        </div>
      </form>
      ${passo === 0 ? `
      <section class="secao restaurar">
        <h2>Já usava o dindin?</h2>
        <p class="ajuda">Reinstalou ou trocou de celular? Restaure o backup (o arquivo <strong>dindin-backup-….json</strong> que você baixou em ⚙️ Configurações) e pule toda a configuração.</p>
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
    const erro = lerSecao(SECOES[passo], raiz, rascunho);
    if (erro) return desenhar(erro);
    if (passo < SECOES.length - 1) { passo++; return desenhar(); }
    gravar(rascunho, { primeiraVez: true });
    aoTerminar();
  };
  desenhar();
}

// ---------- tela Configurações ----------

export function mostrarConfiguracoes(raiz, aoSair) {
  const { config, estado } = carregar();
  const rascunho = { config: structuredClone(config), estado: structuredClone(estado) };

  raiz.innerHTML = `
    <header class="topo linha-topo">
      <button type="button" class="link" data-nav="sair">← Voltar</button>
      <h1 class="titulo-tela">Configurações</h1><span></span>
    </header>
    <form class="form" novalidate>
      ${SECOES.map((s) => secaoHtml(s, rascunho)).join("")}
      <p class="erro" role="alert" hidden></p>
      <div class="botoes fixos"><button type="submit" class="primario">Salvar</button></div>
    </form>
    <section class="secao">
      <h2>Backup</h2>
      <p class="ajuda">Seus dados vivem só neste aparelho. Baixe um backup de vez em quando — e use-o para passar tudo para outro celular.</p>
      <div class="botoes">
        <button type="button" class="secundario" data-nav="exportar">Baixar backup</button>
        <label class="botao secundario">Restaurar backup<input type="file" accept="application/json,.json" data-nav="importar" hidden></label>
      </div>
      <p class="aviso-backup" hidden></p>
    </section>
    <section class="secao perigo">
      <h2>Apagar tudo</h2>
      <p class="ajuda">Apaga todos os dados deste aparelho e volta para a configuração inicial. Não tem como desfazer (a não ser com um backup).</p>
      <button type="button" class="perigo" data-nav="apagar">Apagar tudo</button>
    </section>`;

  ligarEventos(raiz, rascunho);

  raiz.onsubmit = (e) => {
    e.preventDefault();
    const saldoAntes = $('[name="saldo"]', raiz).defaultValue;
    for (const s of SECOES) {
      const erro = lerSecao(s, raiz, rascunho);
      if (erro) {
        const caixa = $(".erro", raiz);
        caixa.textContent = erro;
        caixa.hidden = false;
        caixa.scrollIntoView({ block: "center" });
        return;
      }
    }
    // Só regrava o saldo (com a data de hoje) se a pessoa mudou o número.
    if ($('[name="saldo"]', raiz).value === saldoAntes) rascunho.saldoInformado = null;
    gravar(rascunho, { primeiraVez: false });
    aoSair();
  };

  raiz.onclick = (e) => {
    const nav = e.target.closest("[data-nav]")?.dataset.nav;
    if (nav === "sair") aoSair();
    if (nav === "exportar") {
      const blob = new Blob([JSON.stringify(exportar(), null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `dindin-backup-${chave(hoje())}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    }
    if (nav === "apagar" && confirm("Apagar TODOS os dados do dindin deste aparelho?")) {
      apagarTudo();
      location.reload();
    }
  };

  raiz.onchange = async (e) => {
    if (e.target.dataset.nav !== "importar" || !e.target.files[0]) return;
    const aviso = $(".aviso-backup", raiz);
    try {
      importar(JSON.parse(await e.target.files[0].text()));
      aoSair();
    } catch (erro) {
      aviso.textContent = erro.message.startsWith("Esse") ? erro.message : "Não consegui ler esse arquivo.";
      aviso.hidden = false;
    }
  };
}
