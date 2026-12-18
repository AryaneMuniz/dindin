// secoes.js — os pedaços do formulário de configuração.
// O MESMO pedaço serve para os dois lugares:
//   - configuração inicial: mostra uma seção por vez (passo a passo)
//   - tela Configurações: mostra todas juntas
// Cada seção sabe: desenhar o HTML a partir do rascunho, e ler o formulário de volta.
// "rascunho" = cópia de { config, estado } que só é salva quando a pessoa confirma.

import { esc, opcoes, novoId, $, $$ } from "./ui.js";
import { paraCentavos, paraCampo, reais } from "./dinheiro.js";
import { faturaAtual } from "./cartoes.js";
import { moverVencimento } from "./acoes.js";
import { hoje, chave, pagamentoAtual } from "./datas.js";

export const CATEGORIAS_PADRAO = [
  "Mercado", "Comida fora", "Transporte", "Casa", "Saúde", "Pet", "Lazer", "Compras", "Beleza", "Outros",
];

const TIPOS = {
  dia_fixo: "Dia fixo do mês",
  ultimo_dia: "Último dia do mês",
  dia_util: "N-ésimo dia útil",
  semanal: "Semanal / a cada 2 semanas",
};
const MODOS = { antecipa: "Antecipa (dia útil antes)", adia: "Adia (dia útil depois)", mantem: "Mantém a data" };

// ---------- linhas das listas ----------
// Cada item é um <details>: fechado mostra só nome + resumo; tocando, abre os campos.
// Item novo (ainda sem id) já vem aberto.

function item(classeId, novo, titulo, resumo, campos, extra = "") {
  return `
  <details class="linha" ${classeId}${extra}${novo ? " open" : ""}>
    <summary><strong>${esc(titulo)}</strong><small>${esc(resumo)}</small></summary>
    <div class="campos">${campos}
      <button type="button" class="remover" data-acao="remover">Remover</button>
    </div>
  </details>`;
}

export function quandoCai(p) {
  if (p.tipo === "ultimo_dia") return "último dia";
  if (p.tipo === "dia_util") return `${p.n}º dia útil`;
  if (p.tipo === "semanal") return p.aCadaSemanas === 2 ? "a cada 2 semanas" : "toda semana";
  return `dia ${p.dia}`;
}

function linhaPagamento(p = {}) {
  const tipo = p.tipo ?? "dia_fixo";
  return item(`data-id="${esc(p.id ?? novoId())}"`, !p.id, p.nome || "Novo pagamento",
    p.id ? `${quandoCai(p)} · ${reais(p.valor ?? 0)}` : "", `
    <label>Nome<input name="nome" value="${esc(p.nome ?? "")}" placeholder="Ex.: Salário"></label>
    <label>Valor esperado<input name="valor" inputmode="decimal" value="${paraCampo(p.valor)}" placeholder="0,00"></label>
    <label>Quando cai<select name="tipo">${opcoes(TIPOS, tipo)}</select></label>
    <label class="so-dia_fixo">Dia do mês<input name="dia" type="number" min="1" max="31" inputmode="numeric" value="${p.dia ?? ""}"></label>
    <label class="so-dia_util">Qual dia útil (ex.: 5)<input name="n" type="number" min="1" max="23" inputmode="numeric" value="${p.n ?? 5}"></label>
    <label class="so-semanal">Repete a cada<select name="aCadaSemanas">${opcoes({ 1: "1 semana", 2: "2 semanas" }, p.aCadaSemanas ?? 1)}</select></label>
    <label class="nao-dia_util">Se cair em fim de semana ou feriado<select name="seNaoForDiaUtil">${opcoes(MODOS, p.seNaoForDiaUtil ?? "antecipa")}</select></label>
    <label><span class="so-semanal">Data do 1º pagamento</span><span class="nao-semanal">Vale a partir de <small>(opcional)</small></span>
      <input name="inicio" type="date" value="${esc(p.inicio ?? "")}"></label>
    <label>Vale até <small>(opcional)</small><input name="fim" type="date" value="${esc(p.fim ?? "")}"></label>`,
    ` data-tipo="${tipo}"`);
}

function linhaCartao(c = {}, rascunho) {
  const valorAgora = c.id && c.fechamento ? rascunho.estado.faturasAnteriores?.[c.id]?.[faturaAtual(c, hoje())] ?? 0 : 0;
  const pagamentos = { "": "Com o pagamento que cai antes do vencimento" };
  for (const p of rascunho.config.pagamentos ?? []) pagamentos[p.id] = `Com o ${p.nome}`;
  return item(`data-id="${esc(c.id ?? novoId())}"`, !c.id, c.nome || "Novo cartão",
    c.id ? `fecha ${c.fechamento} · vence ${c.vencimento}` : "", `
    <label>Nome do cartão<input name="nome" value="${esc(c.nome ?? "")}" placeholder="Ex.: Cartão roxo"></label>
    <label>Dia do fechamento<input name="fechamento" type="number" min="1" max="31" inputmode="numeric" value="${c.fechamento ?? ""}"></label>
    <label>Dia do vencimento<input name="vencimento" type="number" min="1" max="31" inputmode="numeric" value="${c.vencimento ?? ""}"></label>
    <label>Fatura aberta agora <small>(só compras de ANTES de usar o app)</small><input name="fatura" inputmode="decimal" value="${paraCampo(valorAgora)}"></label>
    <label>Paga a fatura com qual dinheiro?<select name="pagamentoId">${opcoes(pagamentos, c.pagamentoId ?? "")}</select></label>`);
}

function linhaConta(c = {}, rascunho) {
  const pagamentos = { "": "Pela data de vencimento" };
  for (const p of rascunho.config.pagamentos ?? []) pagamentos[p.id] = `Com o ${p.nome}`;
  return item(`data-id="${esc(c.id ?? novoId())}"`, !c.id, c.nome || "Nova conta",
    c.id ? `dia ${c.dia}${c.mudaEm && c.diaNovo ? ` → ${c.diaNovo} em ${c.mudaEm.slice(5)}/${c.mudaEm.slice(2, 4)}` : ""} · ${reais(c.valor ?? 0)}` : "", `
    <label>Conta<input name="nome" value="${esc(c.nome ?? "")}" placeholder="Ex.: Aluguel"></label>
    <label>Valor<input name="valor" inputmode="decimal" value="${paraCampo(c.valor)}" placeholder="0,00"></label>
    <label>Dia do vencimento<input name="dia" type="number" min="1" max="31" inputmode="numeric" value="${c.dia ?? ""}"></label>
    <label>O vencimento muda a partir de <small>(opcional)</small><input name="mudaEm" type="month" value="${esc(c.mudaEm ?? "")}"></label>
    <label>Novo dia do vencimento<input name="diaNovo" type="number" min="1" max="31" inputmode="numeric" value="${c.diaNovo ?? ""}"></label>
    <label>Pago com qual dinheiro?<select name="pagamentoId">${opcoes(pagamentos, c.pagamentoId ?? "")}</select></label>`);
}

function linhaAssinatura(a = {}, rascunho) {
  const cartoes = {};
  for (const c of rascunho.config.cartoes ?? []) cartoes[c.id] = c.nome;
  const cats = {};
  for (const c of rascunho.config.categorias ?? CATEGORIAS_PADRAO) cats[c] = c;
  return item(`data-id="${esc(a.id ?? novoId())}"`, !a.id, a.nome || "Nova assinatura",
    a.id ? `dia ${a.dia} · ${reais(a.valor ?? 0)}` : "", `
    <label>Nome<input name="nome" value="${esc(a.nome ?? "")}" placeholder="Ex.: Streaming"></label>
    <label>Valor por mês<input name="valor" inputmode="decimal" value="${paraCampo(a.valor)}" placeholder="0,00"></label>
    <label>Dia da cobrança<input name="dia" type="number" min="1" max="31" inputmode="numeric" value="${a.dia ?? ""}"></label>
    <label>Cartão<select name="cartaoId">${opcoes(cartoes, a.cartaoId ?? "")}</select></label>
    <label>Categoria<select name="categoria">${opcoes(cats, a.categoria ?? "Outros")}</select></label>`);
}

function linhaObjetivo(o = {}, rascunho) {
  const pagamentos = { "": "Não separar automaticamente" };
  for (const p of rascunho.config.pagamentos ?? []) pagamentos[p.id] = `Com o ${p.nome}`;
  const guardado = o.id ? rascunho.estado.objetivos?.[o.id] ?? 0 : 0;
  return item(`data-id="${esc(o.id ?? novoId())}"`, !o.id, o.nome || "Novo objetivo",
    o.id ? `${reais(guardado)} de ${reais(o.alvo ?? 0)}` : "", `
    <label>Nome<input name="nome" value="${esc(o.nome ?? "")}" placeholder="Ex.: Viagem"></label>
    <label>Quanto precisa<input name="alvo" inputmode="decimal" value="${paraCampo(o.alvo)}" placeholder="0,00"></label>
    <label>Até quando<input name="prazo" type="month" value="${esc(o.prazo ?? "")}"></label>
    <label>Quanto já tem<input name="guardado" inputmode="decimal" value="${paraCampo(guardado)}" placeholder="0,00"></label>
    <label>Separar com qual dinheiro?<select name="pagamentoId">${opcoes(pagamentos, o.pagamentoId ?? "")}</select></label>`);
}

const LINHAS = { pagamentos: linhaPagamento, cartoes: linhaCartao, contasFixas: linhaConta,
                 assinaturas: linhaAssinatura, objetivos: linhaObjetivo };

function lista(nome, itens, rascunho, textoBotao) {
  return `
  <div class="lista" data-lista="${nome}">${(itens ?? []).map((i) => LINHAS[nome](i, rascunho)).join("")}</div>
  <button type="button" class="secundario" data-acao="adicionar" data-lista="${nome}">${textoBotao}</button>`;
}

/** Lê os campos de cada linha de uma lista. */
function lerLinhas(raiz, nome) {
  return $$(`[data-lista="${nome}"] > .linha`, raiz).map((linha) => {
    const campo = (n) => $(`[name="${n}"]`, linha)?.value.trim() ?? "";
    return { id: linha.dataset.id, campo };
  });
}

const numero = (t) => (t === "" ? null : Number(t));
const diaValido = (d) => Number.isInteger(d) && d >= 1 && d <= 31;

// ---------- as seções ----------

export const SECOES = [
  {
    id: "nome",
    titulo: "Como você quer ser chamada?",
    ajuda: "Aparece na saudação do app.",
    html: (r) => `<label>Nome<input name="nome" value="${esc(r.config.nome ?? "")}" placeholder="Ex.: Ary" autocomplete="given-name"></label>`,
    ler(raiz, r) {
      r.config.nome = $('[name="nome"]', raiz).value.trim();
      return null;
    },
  },
  {
    id: "pagamentos",
    titulo: "Quando o dinheiro entra?",
    ajuda: "Cadastre cada pagamento que você recebe (adiantamento, salário, freela…). O app usa isso para saber quantos dias o dinheiro precisa durar.",
    obrigatoria: true,
    // Sem nenhum ainda (configuração inicial): já começa com um aberto para preencher.
    html: (r) => lista("pagamentos", r.config.pagamentos?.length ? r.config.pagamentos : [{}], r, "+ Adicionar pagamento"),
    ler(raiz, r) {
      const antigos = new Map((r.config.pagamentos ?? []).map((p) => [p.id, p]));
      const novos = [];
      for (const { id, campo } of lerLinhas(raiz, "pagamentos")) {
        const tipo = campo("tipo");
        const nome = campo("nome") || "Pagamento";
        const p = {
          id, nome, tipo,
          valor: paraCentavos(campo("valor")) ?? 0,
          dia: tipo === "dia_fixo" ? numero(campo("dia")) : null,
          n: tipo === "dia_util" ? numero(campo("n")) : null,
          aCadaSemanas: tipo === "semanal" ? Number(campo("aCadaSemanas")) : null,
          seNaoForDiaUtil: campo("seNaoForDiaUtil") || "antecipa",
          inicio: campo("inicio") || null,
          fim: campo("fim") || null,
          ajustes: antigos.get(id)?.ajustes ?? {}, // ajustes manuais continuam valendo
        };
        if (tipo === "dia_fixo" && !diaValido(p.dia)) return `"${nome}": informe o dia do mês (1 a 31).`;
        if (tipo === "dia_util" && !(p.n >= 1 && p.n <= 23)) return `"${nome}": informe qual dia útil (1 a 23).`;
        if (tipo === "semanal" && !p.inicio) return `"${nome}": informe a data do 1º pagamento.`;
        if (p.inicio && p.fim && p.fim < p.inicio) return `"${nome}": o "vale até" está antes do início.`;
        novos.push(p);
      }
      if (novos.length === 0) return "Cadastre pelo menos um pagamento.";
      r.config.pagamentos = novos;
      return null;
    },
  },
  {
    id: "saldo",
    titulo: "Quanto você tem na conta agora?",
    ajuda: "O saldo de hoje, olhando o app do banco. Se o pagamento de hoje já caiu, ele já está aqui dentro.",
    obrigatoria: true,
    html: (r) => `<label>Saldo<input name="saldo" inputmode="decimal" value="${r.estado.saldo?.em ? paraCampo(r.estado.saldo.valor) : ""}" placeholder="0,00"></label>`,
    ler(raiz, r) {
      const valor = paraCentavos($('[name="saldo"]', raiz).value);
      if (valor == null) return "Informe o saldo (pode ser 0).";
      r.saldoInformado = valor; // quem grava é a tela, com a data de hoje
      return null;
    },
  },
  {
    id: "cartoes",
    titulo: "Cartões de crédito",
    ajuda: "Fechamento e vencimento ficam na tela da fatura, no app do banco. Não usa crédito? Pode pular.",
    html: (r) => lista("cartoes", r.config.cartoes, r, "+ Adicionar cartão"),
    ler(raiz, r) {
      const novos = [];
      for (const { id, campo } of lerLinhas(raiz, "cartoes")) {
        const nome = campo("nome") || "Cartão";
        const c = {
          id, nome,
          fechamento: numero(campo("fechamento")),
          vencimento: numero(campo("vencimento")),
          pagamentoId: campo("pagamentoId") || null,
        };
        if (!diaValido(c.fechamento) || !diaValido(c.vencimento)) return `"${nome}": informe os dias de fechamento e vencimento (1 a 31).`;
        // Mudou fechamento ou vencimento? Primeiro as faturas vão para as datas novas.
        const antigo = (r.config.cartoes ?? []).find((x) => x.id === id);
        if (antigo && (antigo.vencimento !== c.vencimento || antigo.fechamento !== c.fechamento)) {
          r.estado = moverVencimento({ estado: r.estado, cartaoId: id, antigo, novo: c });
        }
        // O campo mostra a fatura de agora calculada com os dias ANTIGOS. Se a pessoa não
        // mexeu no número, não regrava nada (senão, trocando o dia, o valor iria parar numa
        // segunda fatura e contaria em dobro).
        if (antigo?.fechamento) {
          const chaveAntes = faturaAtual(c, hoje()); // a de agora, já movida para as datas novas
          const valorAntes = r.estado.faturasAnteriores?.[id]?.[chaveAntes] ?? 0;
          if ((paraCentavos(campo("fatura")) ?? 0) === valorAntes) { novos.push(c); continue; }
        }
        // O valor digitado é o da fatura aberta agora: grava no estado, pelo vencimento.
        // Total da fatura = compras lançadas no app + o que já tinha antes (o digitado).
        const fa = faturaAtual(c, hoje());
        const digitado = paraCentavos(campo("fatura")) ?? 0;
        r.estado.faturas ??= {};
        r.estado.faturas[id] ??= {};
        r.estado.faturasAnteriores ??= {};
        r.estado.faturasAnteriores[id] ??= {};
        const doApp = Math.max(0, (r.estado.faturas[id][fa] ?? 0) - (r.estado.faturasAnteriores[id][fa] ?? 0));
        r.estado.faturas[id][fa] = doApp + digitado;
        r.estado.faturasAnteriores[id][fa] = digitado;
        novos.push(c);
      }
      r.config.cartoes = novos;
      return null;
    },
  },
  {
    id: "contasFixas",
    titulo: "Contas fixas",
    ajuda: "Aluguel, luz, internet, faculdade… Em \"pago com qual dinheiro?\" escolha o pagamento que cobre a conta: ela fica reservada desde o dia em que esse dinheiro cai.",
    html: (r) => lista("contasFixas", r.config.contasFixas, r, "+ Adicionar conta"),
    ler(raiz, r) {
      const novos = [];
      for (const { id, campo } of lerLinhas(raiz, "contasFixas")) {
        const nome = campo("nome") || "Conta";
        const c = { id, nome, valor: paraCentavos(campo("valor")) ?? 0, dia: numero(campo("dia")), pagamentoId: campo("pagamentoId") || null };
        if (!diaValido(c.dia)) return `"${nome}": informe o dia do vencimento (1 a 31).`;
        const mudaEm = campo("mudaEm"), diaNovo = numero(campo("diaNovo"));
        if (mudaEm || campo("diaNovo")) {
          if (!/^\d{4}-\d{2}$/.test(mudaEm ?? "")) return `"${nome}": escolha o mês em que o vencimento muda.`;
          if (!diaValido(diaNovo)) return `"${nome}": informe o novo dia do vencimento (1 a 31).`;
          Object.assign(c, { mudaEm, diaNovo });
        }
        // Desde quando vale: conta nova não fica "atrasada" nos meses de antes do cadastro.
        // Na configuração inicial fica sem data: o app pergunta "já pagou?" no fim.
        const antiga = (r.config.contasFixas ?? []).find((x) => x.id === id);
        if (antiga?.desde) c.desde = antiga.desde;
        // Configuração inicial: vale desde o começo do período (o app pergunta "já pagou?"
        // no fim). Cadastrada depois, em Ajustes: vale a partir de hoje.
        else if (!antiga) c.desde = chave(r.primeiraVez ? pagamentoAtual(r.config.pagamentos ?? [], hoje())?.data ?? hoje() : hoje());
        novos.push(c);
      }
      r.config.contasFixas = novos;
      return null;
    },
  },
  {
    id: "metas",
    titulo: "Guardar e investir",
    ajuda: "Quanto separar por mês e com qual pagamento. A reserva de emergência costuma ser de 3 a 6 meses do seu custo de vida.",
    html(r) {
      const m = r.config.metas ?? {};
      const pagamentos = { "": "Não separar automaticamente" };
      for (const p of r.config.pagamentos ?? []) pagamentos[p.id] = `Com o ${p.nome}`;
      return `
      <label>Guardar por mês<input name="guardar" inputmode="decimal" value="${paraCampo(m.guardar ?? 0)}"></label>
      <label>Investir por mês<input name="investir" inputmode="decimal" value="${paraCampo(m.investir ?? 0)}"></label>
      <label>Separar com qual dinheiro?<select name="pagamentoId">${opcoes(pagamentos, m.pagamentoId ?? "")}</select></label>
      <label>Tamanho da reserva de emergência<input name="reservaAlvo" inputmode="decimal" value="${paraCampo(m.reservaAlvo ?? 0)}"></label>
      <label>Quanto já tem guardado na reserva<input name="reserva" inputmode="decimal" value="${paraCampo(r.estado.reserva ?? 0)}"></label>
      <label class="check"><input name="reservaPrimeiro" type="checkbox"${m.reservaPrimeiro ?? true ? " checked" : ""}>
        Reserva primeiro: enquanto ela não completa, guardar + investir vão para ela</label>`;
    },
    ler(raiz, r) {
      const campo = (n) => $(`[name="${n}"]`, raiz);
      r.config.metas = {
        guardar: paraCentavos(campo("guardar").value) ?? 0,
        investir: paraCentavos(campo("investir").value) ?? 0,
        pagamentoId: campo("pagamentoId").value || null,
        reservaAlvo: paraCentavos(campo("reservaAlvo").value) ?? 0,
        reservaPrimeiro: campo("reservaPrimeiro").checked,
      };
      r.estado.reserva = paraCentavos(campo("reserva").value) ?? 0;
      return null;
    },
  },
  {
    id: "objetivos",
    soAjustes: true,
    titulo: "Objetivos",
    ajuda: "Uma viagem, um curso, um presente… Diga quanto precisa e até quando: o app divide o que falta pelos pagamentos até lá e separa a parte de cada um, como as contas.",
    html: (r) => lista("objetivos", r.config.objetivos, r, "+ Adicionar objetivo"),
    ler(raiz, r) {
      const novos = [];
      const guardados = {};
      for (const { id, campo } of lerLinhas(raiz, "objetivos")) {
        const nome = campo("nome") || "Objetivo";
        const o = { id, nome, alvo: paraCentavos(campo("alvo")) ?? 0, prazo: campo("prazo") || null, pagamentoId: campo("pagamentoId") || null };
        if (!(o.alvo > 0)) return `"${nome}": informe quanto precisa.`;
        if (!o.prazo) return `"${nome}": informe até quando.`;
        guardados[id] = paraCentavos(campo("guardado")) ?? 0;
        novos.push(o);
      }
      r.config.objetivos = novos;
      r.estado.objetivos = guardados;
      return null;
    },
  },
  {
    id: "assinaturas",
    soAjustes: true,
    titulo: "Assinaturas",
    ajuda: "Cobranças que vêm todo mês no cartão. No dia da cobrança elas viram um gasto sozinhas; antes disso já contam na fatura em que vão cair.",
    html: (r) => (r.config.cartoes ?? []).length
      ? lista("assinaturas", r.config.assinaturas, r, "+ Adicionar assinatura")
      : '<p class="apagado">Cadastre um cartão primeiro.</p>',
    ler(raiz, r) {
      if (!(r.config.cartoes ?? []).length) return null;
      const novos = [];
      for (const { id, campo } of lerLinhas(raiz, "assinaturas")) {
        const nome = campo("nome") || "Assinatura";
        const a = { id, nome, valor: paraCentavos(campo("valor")) ?? 0, dia: numero(campo("dia")),
                    cartaoId: campo("cartaoId"), categoria: campo("categoria") || "Outros" };
        if (!(a.valor > 0)) return `"${nome}": informe o valor.`;
        if (!diaValido(a.dia)) return `"${nome}": informe o dia da cobrança (1 a 31).`;
        // Vale a partir de hoje: cobranças de antes do cadastro não viram gasto.
        a.desde = (r.config.assinaturas ?? []).find((x) => x.id === id)?.desde ?? chave(hoje());
        novos.push(a);
      }
      r.config.assinaturas = novos;
      return null;
    },
  },
  {
    id: "categorias",
    titulo: "Categorias de gasto",
    ajuda: "Separe por vírgula. Elas aparecem como botões na hora de lançar um gasto.",
    html: (r) => `<label>Categorias<textarea name="categorias" rows="3">${esc((r.config.categorias ?? CATEGORIAS_PADRAO).join(", "))}</textarea></label>`,
    ler(raiz, r) {
      const lista = $('[name="categorias"]', raiz).value.split(",").map((t) => t.trim()).filter(Boolean);
      r.config.categorias = lista.length ? [...new Set(lista)] : CATEGORIAS_PADRAO;
      return null;
    },
  },
];

/** Liga os botões "+ Adicionar" / "Remover" e o "Quando cai" que mostra/esconde campos.
 *  Usa DELEGAÇÃO: um único ouvinte na raiz atende até as linhas criadas depois. */
export function ligarEventos(raiz, rascunho) {
  raiz.addEventListener("click", (e) => {
    const botao = e.target.closest("[data-acao]");
    if (!botao) return;
    if (botao.dataset.acao === "remover") botao.closest(".linha").remove();
    if (botao.dataset.acao === "adicionar") {
      const nome = botao.dataset.lista;
      const destino = $(`[data-lista="${nome}"].lista`, raiz);
      destino.insertAdjacentHTML("beforeend", LINHAS[nome]({}, rascunho));
      destino.lastElementChild.querySelector("input")?.focus();
    }
  });
  // O nome digitado já aparece no título do item.
  raiz.addEventListener("input", (e) => {
    if (e.target.name !== "nome") return;
    const titulo = e.target.closest(".linha")?.querySelector("summary strong");
    if (titulo) titulo.textContent = e.target.value || "Sem nome";
  });
  raiz.addEventListener("change", (e) => {
    if (e.target.name === "tipo") e.target.closest(".linha").dataset.tipo = e.target.value;
  });
}
