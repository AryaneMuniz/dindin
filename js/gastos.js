// gastos.js — tela "Gastos do mês": total por categoria, crédito × débito e a lista,
// com a opção de apagar um lançamento (que desfaz o efeito no saldo / na fatura) e de desfazer.

import { carregar, salvarEstado, salvarConfig } from "./armazenamento.js";
import { resumoDoMes, resumoDoAno, compararComMesAnterior } from "./resumo.js";
import { editar } from "./lancar.js";
import { removerLancamento } from "./lancamentos.js";
import { hoje, lerChave } from "./datas.js";
import { reais, paraCentavos, paraCampo } from "./dinheiro.js";
import { esc, $, diaCurto } from "./ui.js";
import { numero, barra, pegarFoco, destacar } from "./movimento.js";
import { compartilharResumo } from "./compartilhar.js";
import { icone } from "./icones.js";
import { seloCategoria, rostoDaCategoria, historicoCategoria } from "./categorias.js";

const nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const diaSemana = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });

let mesVisto = null; // "2026-12" — lembra o mês aberto enquanto o app está aberto
let verAno = false;    // tabela do ano (como o "Resumo Economia" da planilha)
let editandoLimite = null; // categoria escolhida: a lista mostra só ela e abre o limite
let busca = "";            // texto da busca (procura em todos os meses)
let buscaAberta = false;   // a lupa no topo abre o campo
let apagado = null;        // { antes, depois, ate }: o último apagado, para o "desfazer"
let aviso = "";            // aviso rápido no topo (some sozinho)

/** Sem acento e minúsculo: "Saúde" acha "saude". */
const normal = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const pct = (x) => (x == null ? "—" : `${Math.round(x * 100)}%`);

export function mostrarGastos(raiz, irPara) {
  const { config, estado } = carregar();
  const h = hoje();
  const foco = pegarFoco("categoria");
  if (foco) editandoLimite = foco.cat;
  mesVisto ??= `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}`;
  const [ano, mes] = mesVisto.split("-").map(Number);
  const cartoes = new Map((config.cartoes ?? []).map((c) => [c.id, c.nome]));

  const doMes = estado.lancamentos
    .filter((l) => l.data.startsWith(mesVisto))
    .sort((a, b) => b.data.localeCompare(a.data) || (b.criadoEm ?? "").localeCompare(a.criadoEm ?? ""));
  const gastos = doMes.filter((l) => l.tipo === "gasto");
  const total = gastos.reduce((s, l) => s + l.valor, 0);
  const noCredito = gastos.filter((l) => l.forma === "credito");

  const porCategoria = new Map();
  for (const l of gastos) porCategoria.set(l.categoria, (porCategoria.get(l.categoria) ?? 0) + l.valor);
  // Categorias com limite aparecem mesmo sem gasto no mês (barra vazia).
  const limites = config.limites ?? {};
  for (const cat of Object.keys(limites)) if (!porCategoria.has(cat)) porCategoria.set(cat, 0);
  const categorias = [...porCategoria].sort((a, b) => b[1] - a[1]);
  const maior = Math.max(1, ...categorias.map(([, v]) => v));
  const res = resumoDoMes({ estado, anoMes: mesVisto });
  const cmp = compararComMesAnterior({ estado, anoMes: mesVisto, hoje: h });
  const nomeAnterior = new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(lerChave(`${cmp.mesAnterior}-01`)).replace(".", "");
  /** "↑ 30% vs nov" (só quando dá para comparar e a diferença é de pelo menos 10%). */
  const variacao = (cat) => {
    const antes = cmp.anterior.get(cat) ?? 0, agora = cmp.atual.get(cat) ?? 0;
    if (!antes || !agora) return "";
    const p = Math.round(((agora - antes) / antes) * 100);
    if (Math.abs(p) < 10) return "";
    return `<small class="variacao ${p > 0 ? "subiu" : "caiu"}">${p > 0 ? "↑" : "↓"} ${Math.abs(p)}% vs ${nomeAnterior}</small>`;
  };
  // Busca: em todos os meses, por categoria, descrição, cartão ou valor.
  const termo = normal(busca.trim());
  const achados = termo ? estado.lancamentos.filter((l) => normal([l.categoria, l.descricao, cartoes.get(l.cartaoId),
    l.tipo === "entrada" ? "entrada" : l.forma === "credito" ? "credito" : "debito pix", reais(l.valor)].join(" ")).includes(termo))
    .sort((a, b) => b.data.localeCompare(a.data)) : null;
  const doAno = verAno ? resumoDoAno({ estado, ano }) : null;
  const nomeMesCurto = new Intl.DateTimeFormat("pt-BR", { month: "short" });

  // Ritmo: só no mês atual e depois do dia 5 (antes disso a conta engana).
  const mesAtual = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}`;
  const diasNoMes = new Date(ano, mes, 0).getDate();
  // Compra parcelada é planejada (não se repete todo dia): entra uma vez só, fora da média.
  const parcelado = gastos.filter((l) => l.parcelas?.length > 1).reduce((s, l) => s + l.valor, 0);
  const comum = total - parcelado;
  const ritmo = mesVisto === mesAtual && h.getDate() >= 5 && h.getDate() < diasNoMes && comum > 0
    ? Math.round((comum / h.getDate() * diasNoMes + parcelado) / 1000) * 1000 : 0;

  /** Gráfico dos últimos 6 meses da categoria escolhida. Tocar numa barra abre aquele mês. */
  const historicoHtml = (cat) => {
    const h = historicoCategoria({ estado, categoria: cat, anoMes: mesVisto });
    const topo = Math.max(1, ...h.map((x) => x.valor));
    const media = h.reduce((s, x) => s + x.valor, 0) / h.length;
    const [W, base, alto] = [300, 92, 64];
    const passo = W / h.length, larg = Math.min(24, passo * 0.45);
    const mesCurto = new Intl.DateTimeFormat("pt-BR", { month: "short" });
    const yMedia = base - (media / topo) * alto;
    const barras = h.map((x, i) => {
      const alt = (x.valor / topo) * alto, x0 = passo * i + (passo - larg) / 2, y = base - alt, r = Math.min(4, alt);
      const nomeM = mesCurto.format(lerChave(`${x.anoMes}-01`)).replace(".", "");
      const atual = x.anoMes === mesVisto;
      return `
        <g class="barra-mes${atual ? " atual" : ""}" data-ir-mes="${x.anoMes}"><title>${nomeM}: ${reais(x.valor)}</title>
          <rect class="alvo" x="${passo * i}" y="0" width="${passo}" height="112"/>
          ${alt > 0 ? `<path d="M${x0} ${base}V${y + r}Q${x0} ${y} ${x0 + r} ${y}H${x0 + larg - r}Q${x0 + larg} ${y} ${x0 + larg} ${y + r}V${base}Z"/>` : ""}
          ${atual ? `<text class="rotulo" x="${x0 + larg / 2}" y="${y - 6}" text-anchor="middle">${reais(x.valor).replace(/,\d\d$/, "")}</text>` : ""}
          <text x="${x0 + larg / 2}" y="108" text-anchor="middle">${nomeM}</text>
        </g>`;
    }).join("");
    return `
      <figure class="grafico-cat" style="--c: var(--cat-${rostoDaCategoria(cat).cor})">
        <svg viewBox="0 12 ${W} 100" role="img" aria-label="${esc(cat)} nos últimos 6 meses">
          <line class="base" x1="0" x2="${W}" y1="${base}" y2="${base}"/>
          ${media > 0 ? `<line class="media" x1="0" x2="${W}" y1="${yMedia}" y2="${yMedia}"/>` : ""}
          ${barras}
        </svg>
        <figcaption>média ${reais(Math.round(media))}/mês · toque num mês para abrir</figcaption>
      </figure>`;
  };

  // Agrupa a lista por dia
  const porDia = new Map();
  const daLista = editandoLimite ? doMes.filter((l) => l.tipo === "gasto" && l.categoria === editandoLimite) : doMes;
  for (const l of daLista) (porDia.get(l.data) ?? porDia.set(l.data, []).get(l.data)).push(l);

  const podeDesfazer = apagado && Date.now() < apagado.ate;
  const textoAviso = aviso;
  aviso = "";
  const conteudoMes = `
    <div class="linha-topo mes">
      <button type="button" class="secundario" data-mes="-1" aria-label="Mês anterior">‹</button>
      <strong class="nome-mes">${nomeMes.format(new Date(ano, mes - 1, 1))}</strong>
      <button type="button" class="secundario" data-mes="1" aria-label="Próximo mês">›</button>
    </div>

    <section class="bloco">
      <div class="resumo-topo"><span>Gastei no mês</span><strong>${numero(`gastos:${mesVisto}`, total)}</strong>
        ${noCredito.length ? `<small>${reais(noCredito.reduce((s, l) => s + l.valor, 0))} no crédito</small>` : ""}
        ${ritmo ? `<small>no ritmo de agora, fecha o mês em uns <b>${reais(ritmo)}</b></small>` : ""}</div>
      ${categorias.map(([cat, v]) => {
        const lim = limites[cat];
        const uso = lim ? v / lim : null;
        const estadoBarra = uso == null ? "" : uso > 1 ? "passou" : uso >= 0.8 ? "perto" : "";
        return `
        <div class="categoria${editandoLimite === cat ? " ativa" : ""}" style="--c: var(--cat-${rostoDaCategoria(cat).cor})">
          <div class="linha-bloco"><span><button type="button" class="link-cat" data-limite="${esc(cat)}">${seloCategoria(cat)}${esc(cat)}</button> ${variacao(cat)}</span>
            <strong>${reais(v)}${lim ? ` <small>de ${reais(lim)}</small>` : ""}</strong></div>
          <div class="progresso ${estadoBarra}">${barra(`cat:${mesVisto}:${cat}`, (lim ? uso : v / maior) * 100)}</div>
          ${uso > 1 ? `<p class="pequeno negativo">Passou ${reais(v - lim)} do limite</p>` : ""}
          ${editandoLimite === cat ? historicoHtml(cat) : ""}
          ${editandoLimite === cat ? `
          <form class="inline" data-form="limite" data-cat="${esc(cat)}">
            <input name="valor" inputmode="decimal" placeholder="Limite no mês (0 = sem)" value="${lim ? paraCampo(lim) : ""}" aria-label="Limite de ${esc(cat)}">
            <button class="secundario">Salvar</button>
          </form>` : ""}
        </div>`;
      }).join("")}
      ${categorias.length ? '<p class="pequeno apagado">Toque numa categoria para ver só ela e pôr um limite.</p>' : ""}
      ${gastos.length ? "" : '<p class="apagado pequeno">Nenhum gasto lançado neste mês.</p>'}
    </section>

    <section class="bloco">
      <div class="linha-topo"><h2>Resumo do mês</h2>
        <span><button type="button" class="link pequeno" data-acao="ano">${verAno ? "fechar o ano" : `ver ${ano}`}</button>
          <button type="button" class="olho" data-acao="compartilhar" aria-label="Compartilhar o resumo">${icone("compartilhar")}</button></span></div>
      <div class="linha-bloco"><span>Entrou</span><strong class="positivo">${reais(res.entradas)}</strong></div>
      <div class="linha-bloco"><span>Débito / Pix</span><strong>${reais(res.diaADia)}</strong></div>
      ${res.contas ? `<div class="linha-bloco"><span>Contas pagas</span><strong>${reais(res.contas)}</strong></div>` : ""}
      ${res.faturas ? `<div class="linha-bloco"><span>Faturas pagas</span><strong>${reais(res.faturas)}</strong></div>` : ""}
      ${res.credito ? `<div class="linha-bloco"><span>Compras no crédito <small>(saem na fatura)</small></span><strong class="apagado">${reais(res.credito)}</strong></div>` : ""}
      ${res.guardado ? `<div class="linha-bloco"><span>Guardei / investi</span><strong>${reais(res.guardado)}</strong></div>` : ""}
      <div class="linha-bloco total"><span>Economia</span><strong>${pct(res.economia)}</strong></div>
      ${doAno ? `
      <table class="extrato ano">
        <thead><tr><th>Mês</th><th>Entrou</th><th>Guardei</th><th>%</th></tr></thead>
        <tbody>${doAno.meses.map((m, i) => `
          <tr class="${m.anoMes === mesVisto ? "atual" : ""}"><td>${nomeMesCurto.format(new Date(ano, i, 1)).replace(".", "")}</td>
            <td>${m.entradas ? reais(m.entradas) : "—"}</td><td>${m.guardado ? reais(m.guardado) : "—"}</td><td>${pct(m.economia)}</td></tr>`).join("")}
          <tr class="total"><td>Total</td><td>${reais(doAno.total.entradas)}</td><td>${reais(doAno.total.guardado)}</td><td>${pct(doAno.total.economia)}</td></tr>
        </tbody>
      </table>` : ""}
    </section>

    ${(editandoLimite ? `<p class="filtro pequeno">Só ${esc(editandoLimite)} · <button type="button" class="link pequeno" data-limite="${esc(editandoLimite)}">ver tudo</button></p>` : "") + (porDia.size ? `
    <section class="bloco lista">${[...porDia].map(([data, itens]) => `
      <div class="sub"><h2 class="dia">${diaSemana.format(lerChave(data))}</h2></div>
      <ul class="lancamentos">${itens.map((l) => itemHtml(l, cartoes)).join("")}</ul>`).join("")}
    </section>` : "")}`;

  const resultado = achados ? `
    <section class="bloco">
      <div class="linha-topo"><h2>${achados.length} encontrado${achados.length === 1 ? "" : "s"}</h2>
        <strong>${reais(achados.filter((l) => l.tipo === "gasto").reduce((s, l) => s + l.valor, 0))}</strong></div>
      ${achados.length ? `<ul class="lancamentos">${achados.map((l) => itemHtml(l, cartoes, true)).join("")}</ul>`
        : '<p class="apagado pequeno">Nada com esse nome, categoria ou valor.</p>'}
    </section>` : "";

  const mostrarBusca = buscaAberta || Boolean(busca);
  raiz.innerHTML = `
    <header class="topo"><div class="linha-topo">
      <h1 class="titulo-tela">Gastos</h1>
      <button type="button" class="olho" data-acao="buscar" aria-pressed="${mostrarBusca}" aria-label="${mostrarBusca ? "Fechar a busca" : "Buscar lançamentos"}">${icone(mostrarBusca ? "fechar" : "lupa")}</button>
    </div></header>
    ${mostrarBusca ? `
    <form class="busca" data-form="busca" role="search">
      <input name="busca" type="search" placeholder="Nome, categoria ou valor" value="${esc(busca)}" aria-label="Buscar lançamentos" autocomplete="off">
    </form>` : ""}
    ${achados ? resultado : conteudoMes}
    ${textoAviso ? `<p class="toast" role="status">${esc(textoAviso)}${podeDesfazer ? ' <button type="button" class="desfazer" data-acao="desfazer">desfazer</button>' : ""}</p>` : ""}`;
  if (textoAviso) setTimeout(() => { const t = $(".toast", raiz); if (t) t.hidden = true; }, podeDesfazer ? 6000 : 2500);

  if (foco) destacar($(".categoria.ativa", raiz));

  // Busca: refaz a tela a cada letra e devolve o cursor para o campo.
  raiz.oninput = (e) => {
    if (e.target.name !== "busca") return;
    busca = e.target.value;
    mostrarGastos(raiz, irPara);
    const campo = $('[name="busca"]', raiz);
    campo.focus();
    campo.setSelectionRange(campo.value.length, campo.value.length);
  };

  raiz.onsubmit = (e) => {
    e.preventDefault();
    if (e.target.dataset.form === "busca") return document.activeElement?.blur(); // "buscar" no teclado fecha o teclado
    if (e.target.dataset.form !== "limite") return;
    const v = paraCentavos(e.target.valor.value) ?? 0;
    const novo = structuredClone(config);
    novo.limites = { ...(novo.limites ?? {}) };
    if (v > 0) novo.limites[e.target.dataset.cat] = v;
    else delete novo.limites[e.target.dataset.cat];
    salvarConfig(novo);
    editandoLimite = null;
    mostrarGastos(raiz, irPara);
  };

  raiz.onclick = (e) => {
    if (e.target.closest('[data-nav="voltar"]')) return irPara("inicio");
    if (e.target.closest('[data-acao="buscar"]')) {
      const abrir = !(buscaAberta || busca);
      buscaAberta = abrir;
      if (!abrir) busca = "";
      mostrarGastos(raiz, irPara);
      if (abrir) $('[name="busca"]', raiz)?.focus();
      return;
    }
    if (e.target.closest('[data-acao="desfazer"]')) {
      // Só desfaz se nada mudou depois de apagar (senão perderia o que foi feito no meio).
      const agora = carregar().estado;
      if (apagado && JSON.stringify(agora) === apagado.depois) { salvarEstado(apagado.antes); aviso = "Voltou ✓"; }
      apagado = null;
      return mostrarGastos(raiz, irPara);
    }
    if (e.target.closest('[data-acao="ano"]')) { verAno = !verAno; return mostrarGastos(raiz, irPara); }
    if (e.target.closest('[data-acao="compartilhar"]')) {
      return compartilharResumo({
        titulo: nomeMes.format(new Date(ano, mes - 1, 1)),
        destaque: ["Economia", pct(res.economia)],
        linhas: [["Entrou", res.entradas], ["Débito / Pix", res.diaADia], ["Contas pagas", res.contas],
                 ["Faturas pagas", res.faturas], ["Guardei / investi", res.guardado]],
        categorias: categorias.filter(([, v]) => v > 0),
      });
    }
    const editarId = e.target.closest("[data-editar]")?.dataset.editar;
    if (editarId) { editar(editarId, "gastos"); return irPara("lancar"); }
    const cat = e.target.closest("[data-limite]")?.dataset.limite;
    if (cat !== undefined) { editandoLimite = editandoLimite === cat ? null : cat; return mostrarGastos(raiz, irPara); }
    const irMes = e.target.closest("[data-ir-mes]")?.dataset.irMes;
    if (irMes) { mesVisto = irMes; return mostrarGastos(raiz, irPara); }
    const passo = e.target.closest("[data-mes]")?.dataset.mes;
    if (passo) {
      const d = new Date(ano, mes - 1 + Number(passo), 1);
      mesVisto = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return mostrarGastos(raiz, irPara);
    }
    const apagar = e.target.closest("[data-apagar]")?.dataset.apagar;
    if (apagar) {
      // Apaga na hora; o aviso no topo tem "desfazer" por 6 segundos.
      const depois = removerLancamento({ estado, id: apagar });
      salvarEstado(depois);
      apagado = { antes: estado, depois: JSON.stringify(carregar().estado), ate: Date.now() + 6000 };
      aviso = "Apagado";
      mostrarGastos(raiz, irPara);
    }
  };
}

/** Uma linha da lista (também usada na tela inicial, em "Hoje"). */
export function itemHtml(l, cartoes, comData = false) {
  const titulo = l.tipo === "entrada" ? "Entrada" : l.categoria;
  const detalhe = [
    comData ? diaCurto.format(lerChave(l.data)) : null,
    l.descricao,
    l.tipo === "entrada" ? null : l.forma === "credito"
      ? `${cartoes.get(l.cartaoId) ?? "crédito"}${l.parcelas?.length > 1 ? ` · ${l.parcelas.length}x` : ""} · fatura ${diaCurto.format(lerChave(l.parcelas[0].fatura))}`
      : "débito/pix",
  ].filter(Boolean).join(" · ");
  return `
  <li class="${l.tipo}">
    ${seloCategoria(l.tipo === "entrada" ? "entrada" : l.categoria)}
    <button type="button" class="nome editar" data-editar="${esc(l.id)}" aria-label="Editar ${esc(titulo)}">${esc(titulo)}<small>${esc(detalhe)}</small></button>
    <strong>${l.tipo === "entrada" ? "+ " : ""}${reais(l.valor)}</strong>
    <button type="button" class="apagar" data-apagar="${esc(l.id)}" aria-label="Apagar lançamento">×</button>
  </li>`;
}

export function irParaMesAtual() {
  mesVisto = null;
}
