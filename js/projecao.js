// projecao.js — o "extrato do futuro", igual à planilha: dia a dia, o que entra,
// o que sai e o saldo que vai passando de um dia para o outro, até dezembro do
// ano que vem. Também monta a lista de faturas por mês. Funções puras (sem tela).
//
// O que entra na conta:
//   + pagamentos (o valor configurado em cada um) nas datas certinhas
//   + entradas programadas (13º, freela...) ainda não recebidas
//   − contas fixas: no dia do pagamento que paga a conta (ou no vencimento)
//   − faturas ainda não pagas, no dia do vencimento (o que já se sabe delas)
//   − guardar/investir, no dia do pagamento escolhido nas metas
//   − gasto do dia a dia (um valor por dia que a pessoa escolhe), a partir de amanhã
// O que já passou e está pago não entra de novo; o que está atrasado entra HOJE.

import { chave, lerChave, somarDias, criarData, ultimoDiaDoMes, pagamentosEntre, pagamentoAtual, proximoDiaDoMes, diaDaConta, proximoVencimentoDaConta } from "./datas.js";
import { chaveRecebimento } from "./acoes.js";
import { faturaAtual } from "./cartoes.js";
import { assinaturasPrevistas } from "./assinaturas.js";

const maior = (a, b) => (a > b ? a : b);

/** Dia X do mês, sem passar do último dia (31 em fevereiro → 28/29). */
function diaNoMes(ano, mes, dia) {
  return criarData(ano, mes, Math.min(dia, ultimoDiaDoMes(ano, mes)));
}

/** Último dia do ano que vem: até onde a planilha ia. */
export function fimDoAnoQueVem(hoje) {
  return criarData(hoje.getFullYear() + 1, 12, 31);
}

/** Média de gasto por dia nos últimos 30 dias (débito + crédito). Sugestão para a projeção. */
export function mediaDiaria({ estado, hoje }) {
  const de = chave(somarDias(hoje, -29));
  const ate = chave(hoje);
  const total = estado.lancamentos
    .filter((l) => l.tipo === "gasto" && !l.assinatura && l.data >= de && l.data <= ate) // assinatura já conta na fatura
    .reduce((s, l) => s + l.valor, 0);
  // Divide pelos dias em que o app foi usado (no máximo 30). Com menos de 7 dias
  // a média ainda não diz nada: devolve 0 (sem sugestão).
  const usaDesde = estado.usaDesde && estado.usaDesde > de ? lerChave(estado.usaDesde) : somarDias(hoje, -29);
  const dias = Math.round((hoje - usaDesde) / 86400000) + 1;
  if (dias < 7) return 0;
  return Math.round(total / Math.min(30, dias));
}

/** Todos os acontecimentos futuros, cada um com data e valor (+ entra, − sai). */
// comPagos: inclui também as contas e faturas já pagas (marcadas com pago: true), para a
// lista "A pagar" poder mostrar e desmarcar. A conta do dinheiro NUNCA usa isso.
export function eventosFuturos({ config, estado, hoje, ate, contarAntes = false, comPagos = false }) {
  const eventos = [];
  const pagos = estado.pagos ?? {};
  const atual = pagamentoAtual(config.pagamentos, hoje);
  const inicio = atual ? atual.data : hoje; // começo do período atual
  // Contas fixas olham para trás até o período em que a pessoa começou a usar o app:
  // uma conta de um período que já acabou e não foi marcada continua aparecendo (atrasada).
  const comecou = estado.usaDesde ? lerChave(estado.usaDesde) : inicio;
  const desde = pagamentoAtual(config.pagamentos, comecou)?.data ?? comecou;
  const inicioContas = desde < inicio ? desde : inicio;
  // data = quando pesa (nunca antes de hoje); original = o dia certo dela.
  // vence: o dia do vencimento, quando é diferente do dia em que pesa (conta ligada a um
  // pagamento pesa no dia do pagamento, mas só está "atrasada" depois do vencimento).
  const add = (data, tipo, nome, valor, { vence = data, ...extra } = {}) =>
    eventos.push({ data: maior(data, hoje), original: vence, tipo, nome, valor, ...extra, atrasado: vence < hoje });
  // Ligado a um pagamento: pesa no dia em que o dinheiro dele cai (o último antes do
  // vencimento), se o vencimento for depois do pagamento seguinte; senão, no vencimento.
  const pesaQuando = (regra, venc) => {
    const p = pagamentoAtual([regra], venc);
    if (!p) return venc;
    const seguinte = pagamentosEntre(config.pagamentos, somarDias(p.data, 1), venc)[0];
    return seguinte ? p.data : venc;
  };
  // Vencimentos de antes de a conta valer não contam: a data do cadastro (conta.desde)
  // ou, nas contas antigas sem essa data, o dia em que a pessoa começou a usar o app.
  const valeDesde = (conta) => {
    const k = conta.desde ?? estado.usaDesde;
    return k ? lerChave(k) : null;
  };

  // ---- pagamentos ----
  if (atual && !estado.recebidos?.[chaveRecebimento(atual)]) {
    add(atual.data, "entrada", atual.regra.nome, atual.regra.valor ?? 0, { aConfirmar: true });
  }
  for (const p of pagamentosEntre(config.pagamentos, somarDias(hoje, 1), ate)) {
    if (estado.recebidos?.[chaveRecebimento(p)]) continue; // caiu antes do dia: já está no saldo
    if ((p.regra.valor ?? 0) > 0) add(p.data, "entrada", p.regra.nome, p.regra.valor);
  }

  // ---- entradas programadas ----
  for (const e of config.entradasProgramadas ?? []) {
    if (estado.recebidos?.[`prog:${e.id}`]) continue;
    const d = lerChave(e.data);
    // "Já contar no pode gastar": na conta do dia ela vale desde hoje.
    const antecipa = contarAntes && e.contarAntes && d > hoje;
    if (d <= ate) add(antecipa ? hoje : d, "entrada", e.nome, e.valor, { aConfirmar: d <= hoje, ...(antecipa ? { chega: d } : {}) });
  }

  // ---- contas fixas ----
  for (const conta of config.contasFixas ?? []) {
    if (!(conta.valor > 0)) continue;
    const regra = conta.pagamentoId && config.pagamentos.find((p) => p.id === conta.pagamentoId);
    if (regra) {
      // Ligada a um pagamento: é paga com o dinheiro dele. Sai no vencimento, se ele cair
      // antes do pagamento seguinte; senão (venceu antes), no dia em que o dinheiro cai.
      // Um vencimento por mês (mesmo que o pagamento seja semanal): cada um é pago
      // pelo pagamento da regra que cai antes dele. O id usa a data desse pagamento
      // (sem ajuste manual de data, para não "despagar" a conta se o dia mudar).
      const vistos = new Set();
      for (const p of pagamentosEntre([regra], inicioContas, ate)) {
        const venc = proximoVencimentoDaConta(conta, p.data);
        if (vistos.has(chave(venc))) continue;
        vistos.add(chave(venc));
        if (valeDesde(conta) && venc < valeDesde(conta)) continue;
        const pagador = pagamentoAtual([regra], venc) ?? p;
        // id = o mesmo de antes (data do pagamento de onde a conta "nasce"), para as
        // contas já marcadas continuarem pagas; o "original" ignora mudança manual de data.
        const id = `conta:${conta.id}:${chave(p.original ?? p.data)}`;
        const idAntigo = `conta:${conta.id}:${chave(p.data)}`;
        const pago = pagos[id] ?? pagos[idAntigo];
        const quando = pesaQuando(regra, venc);
        if (quando > ate) continue;
        if (pago) { if (comPagos && pagador.data >= inicio) add(quando, "conta", conta.nome, -pago.valor, { id: pagos[id] ? id : idAntigo, pago: true, vence: venc }); continue; }
        add(quando, "conta", conta.nome, -conta.valor, { id, vence: venc });
      }
    } else {
      // Sem ligação: sai no dia do vencimento, todo mês.
      let ano = inicioContas.getFullYear(), mes = inicioContas.getMonth() + 1;
      for (;;) {
        const d = diaNoMes(ano, mes, diaDaConta(conta, ano, mes));
        if (d > ate) break;
        const id = `conta:${conta.id}:${chave(d)}`;
        if (valeDesde(conta) && d < valeDesde(conta)) { /* cadastrada depois */ }
        else if (d >= inicioContas && !pagos[id]) add(d, "conta", conta.nome, -conta.valor, { id });
        else if (d >= inicio && pagos[id] && comPagos) add(d, "conta", conta.nome, -pagos[id].valor, { id, pago: true });
        if (++mes === 13) { mes = 1; ano++; }
      }
    }
  }

  // ---- faturas (as que ainda não foram pagas) ----
  // + as assinaturas que ainda vão ser cobradas (amanhã em diante), na fatura em que caem.
  const previstas = {};
  for (const a of assinaturasPrevistas({ config, hoje, ate })) {
    const f = (previstas[a.cartaoId] ??= {});
    f[a.venc] = (f[a.venc] ?? 0) + a.valor;
  }
  for (const cartao of config.cartoes ?? []) {
    const faturas = { ...(estado.faturas?.[cartao.id] ?? {}) };
    for (const [venc, v] of Object.entries(previstas[cartao.id] ?? {})) faturas[venc] = (faturas[venc] ?? 0) + v;
    for (const [venc, total] of Object.entries(faturas)) {
      const id = `fatura:${cartao.id}:${venc}`;
      const d = lerChave(venc);
      if (d > ate) continue;
      const regra = cartao.pagamentoId && config.pagamentos.find((p) => p.id === cartao.pagamentoId);
      const quando = regra ? pesaQuando(regra, d) : d;
      const extra = { id, cartaoId: cartao.id, venc, vence: d };
      if (pagos[id]) {
        if (comPagos && d >= inicio) add(quando, "fatura", `Fatura ${cartao.nome}`, -pagos[id].valor, { ...extra, pago: true });
        // Pagou antes de fechar e comprou de novo: o que entrou depois ainda falta pagar.
        if (total > 0) add(quando, "fatura", `Fatura ${cartao.nome}`, -total, { ...extra, resto: true });
        continue;
      }
      if (total > 0) add(quando, "fatura", `Fatura ${cartao.nome}`, -total, extra);
    }
  }

  // ---- guardar / investir ----
  // Mesma regra do compromissos.js: "reserva primeiro" manda tudo para a reserva até ela
  // completar (contando o que vai sendo guardado mês a mês); depois, tudo vira investimento.
  const metas = config.metas ?? {};
  const guardar = metas.guardar ?? 0, investir = metas.investir ?? 0;
  const regraMetas = metas.pagamentoId && config.pagamentos.find((p) => p.id === metas.pagamentoId);
  if (guardar + investir > 0 && regraMetas) {
    const alvo = metas.reservaAlvo ?? 0;
    let reserva = estado.reserva ?? 0;
    for (const p of pagamentosEntre([regraMetas], inicio, ate)) {
      const k = chave(p.data);
      let partes;
      if (metas.reservaPrimeiro && alvo > 0 && reserva < alvo) {
        partes = [["reserva", "Guardar na reserva", Math.min(guardar + investir, alvo - reserva)]];
      } else if (metas.reservaPrimeiro && alvo > 0) {
        partes = [["investir", "Investir", guardar + investir]];
      } else {
        partes = [["reserva", "Guardar", guardar], ["investir", "Investir", investir]];
      }
      for (const [tipoMeta, nome, valor] of partes) {
        const id = `meta:${tipoMeta}:${k}`;
        if (pagos[id]) {
          if (comPagos) add(p.data, "meta", nome, -pagos[id].valor, { id, metaTipo: tipoMeta, pago: true });
          continue;
        }
        if (valor <= 0) continue;
        add(p.data, "meta", nome, -valor, { id, metaTipo: tipoMeta });
        if (tipoMeta === "reserva") reserva += valor;
      }
    }
  }

  // ---- objetivos (viagem, curso...) ----
  // O que falta ÷ pagamentos até o fim do mês do prazo (os não marcados), arredondado
  // para cima em reais. Marcado = já está em estado.objetivos, então sai do "falta".
  for (const o of config.objetivos ?? []) {
    const regra = o.pagamentoId && config.pagamentos.find((p) => p.id === o.pagamentoId);
    if (!regra || !o.prazo || !(o.alvo > 0)) continue;
    const [pa, pm] = o.prazo.split("-").map(Number);
    const todos = pagamentosEntre([regra], inicio, criarData(pa, pm, ultimoDiaDoMes(pa, pm)));
    const idDe = (p) => `obj:${o.id}:${chave(p.data)}`;
    let falta = Math.max(0, o.alvo - (estado.objetivos?.[o.id] ?? 0));
    let restantes = todos.filter((p) => !pagos[idDe(p)]).length;
    for (const p of todos) {
      if (p.data > ate) break;
      const extra = { id: idDe(p), metaTipo: "objetivo", objetivoId: o.id };
      if (pagos[extra.id]) {
        if (comPagos) add(p.data, "meta", o.nome, -pagos[extra.id].valor, { ...extra, pago: true });
        continue;
      }
      const v = Math.min(falta, Math.ceil(falta / restantes / 100) * 100);
      restantes--;
      if (v <= 0) continue;
      add(p.data, "meta", o.nome, -v, extra);
      falta -= v;
    }
  }

  // Na mesma data: primeiro o que entra, depois o que sai (como no extrato do banco).
  return eventos.sort((a, b) => a.data - b.data || b.valor - a.valor);
}

/**
 * O extrato do futuro, mês a mês.
 * @returns {{ meses: Array<{ano, mes, saldoInicio, entradas, saidas, diaADia, saldoFim,
 *            menor, menorDia, eventos: Array<evento & {saldoDepois}>}>, saldoFinal, menor, menorDia }}
 */
export function projetar({ config, estado, hoje, ate = fimDoAnoQueVem(hoje), gastoDiario = 0 }) {
  const eventos = eventosFuturos({ config, estado, hoje, ate });
  const meses = [];
  let saldo = estado.saldo.valor;
  let menor = saldo, menorDia = hoje;
  let i = 0;
  let m = null;

  for (let d = hoje; d <= ate; d = somarDias(d, 1)) {
    if (!m || d.getMonth() + 1 !== m.mes) {
      m = { ano: d.getFullYear(), mes: d.getMonth() + 1, saldoInicio: saldo, entradas: 0, saidas: 0,
            diaADia: 0, saldoFim: saldo, menor: saldo, menorDia: d, eventos: [] };
      meses.push(m);
    }
    if (d > hoje && gastoDiario > 0) {
      saldo -= gastoDiario;
      m.diaADia += gastoDiario;
    }
    for (; i < eventos.length && eventos[i].data <= d; i++) {
      const ev = eventos[i];
      saldo += ev.valor;
      if (ev.valor >= 0) m.entradas += ev.valor;
      else m.saidas -= ev.valor;
      m.eventos.push({ ...ev, saldoDepois: saldo });
    }
    m.saldoFim = saldo;
    if (saldo < m.menor) { m.menor = saldo; m.menorDia = d; }
    if (saldo < menor) { menor = saldo; menorDia = d; }
  }
  return { meses, saldoFinal: saldo, menor, menorDia };
}

/** O maior gasto por dia (a partir de amanhã) que não deixa o saldo negativo em nenhum
 *  dia até `ate`. Busca binária em centavos usando a própria projeção. 0 = nem sem gastar. */
export function limiteSeguro({ config, estado, hoje, ate }) {
  const ok = (g) => projetar({ config, estado, hoje, ate, gastoDiario: g }).menor >= 0;
  if (!ok(0)) return 0;
  let baixo = 0, alto = 10000;
  while (ok(alto) && alto < 1e9) { baixo = alto; alto *= 2; }
  while (alto - baixo > 1) {
    const meio = Math.floor((baixo + alto) / 2);
    if (ok(meio)) baixo = meio; else alto = meio;
  }
  return baixo;
}

/**
 * "Quanto posso gastar hoje" olhando PARA A FRENTE, como a planilha.
 *
 * Não basta dividir o dinheiro até o próximo pagamento: se o pagamento seguinte já
 * chega comprometido (ex.: o salário quase todo vai para a fatura), gastar tudo agora
 * deixa faltar depois. Então testamos cada dia D até a véspera do 3º pagamento:
 *   dinheiro em D (com tudo que entra e sai até lá) ÷ dias de hoje até D
 * O MENOR desses valores é o quanto dá para gastar por dia sem o saldo ficar negativo
 * em nenhum dia. O dia D que dá o menor valor é o "dia mais apertado".
 *
 * O gasto de hoje volta para a conta (o dia começou com ele), como no calculo.js:
 * assim o valor por dia não muda a cada cafezinho, só o "resta hoje".
 */
export function podeGastar({ config, estado, hoje, gastoHoje = 0 }) {
  const futuros = pagamentosEntre(config.pagamentos, somarDias(hoje, 1), somarDias(hoje, 400));
  if (!futuros.length) return null;
  const ate = futuros[2] ? somarDias(futuros[2].data, -1) : futuros.at(-1).data;
  const eventos = eventosFuturos({ config, estado, hoje, ate, contarAntes: true });

  // O gasto de hoje volta para a conta, porque o que ele tira já está no saldo (débito)
  // ou numa fatura do horizonte (crédito). Compra no crédito cuja fatura vence DEPOIS
  // do horizonte não tem fatura aqui para tirar de novo: não volta.
  const forDoHorizonte = creditoForaDoHorizonte({ config, estado, hoje, ate });
  let base = estado.saldo.valor + gastoHoje - forDoHorizonte;
  let i = 0, melhor = null;
  for (let d = hoje, n = 1; d <= ate; d = somarDias(d, 1), n++) {
    for (; i < eventos.length && eventos[i].data <= d; i++) base += eventos[i].valor;
    const porDia = Math.floor(base / n);
    if (!melhor || porDia < melhor.porDia) melhor = { porDia, ate: d, dias: n, sobra: base, ultimo: i };
  }
  // Na média, dá para contar com dinheiro que ainda não entrou (pagamento sem confirmar,
  // entrada programada "já contar"). HOJE, não: o número de hoje nunca passa do que
  // existe na conta depois das contas de hoje.
  const naoChegou = eventos.filter((ev) => ev.valor > 0 && ev.data <= hoje && (ev.aConfirmar || ev.chega));
  const naConta = estado.saldo.valor + gastoHoje - forDoHorizonte +
    eventos.filter((ev) => ev.data <= hoje && !naoChegou.includes(ev)).reduce((s, ev) => s + ev.valor, 0);
  const limitadoHoje = naoChegou.length > 0 && naConta < melhor.porDia;
  const restaHoje = (limitadoHoje ? naConta : melhor.porDia) - gastoHoje;
  // quando o dinheiro chega: a data da programada; pagamento sem confirmar = sem data
  const espera = naoChegou.find((ev) => ev.chega) ?? naoChegou[0];
  return {
    limitadoHoje,
    esperando: limitadoHoje ? { nome: espera.nome, chega: espera.chega ?? null } : null,
    porDia: melhor.porDia,
    ate: melhor.ate,             // o dia mais apertado
    dias: melhor.dias,           // de hoje até ele, contando hoje
    sobra: melhor.sobra,         // dinheiro nesse dia, sem gasto do dia a dia (com o de hoje devolvido)
    eventos: eventos.slice(0, melhor.ultimo), // tudo que entra e sai até ele
    restaHoje,
    estourou: restaHoje < 0,
    noVermelho: melhor.sobra < 0,
    proximo: futuros[0],
    horizonte: ate,              // até onde a conta olha (véspera do 3º pagamento)
  };
}

/** Parcelas de compras no crédito feitas hoje cujas faturas vencem depois de `ate`
 *  (mas que o gastoDoDia conta como gasto de hoje: até a fatura atual). */
function creditoForaDoHorizonte({ config, estado, hoje, ate }) {
  const k = chave(hoje), limiteHorizonte = chave(ate);
  let total = 0;
  for (const l of estado.lancamentos ?? []) {
    if (l.data !== k || l.tipo !== "gasto" || l.forma !== "credito") continue;
    const cartao = (config.cartoes ?? []).find((c) => c.id === l.cartaoId);
    if (!cartao) continue;
    const atual = faturaAtual(cartao, hoje);
    for (const p of l.parcelas ?? []) if (p.fatura <= atual && p.fatura > limiteHorizonte) total += p.valor;
  }
  return total;
}

/** Em que dia fecha a fatura que vence em `venc` (o último fechamento antes do vencimento). */
export function fechamentoDaFatura(cartao, venc) {
  let ano = venc.getFullYear(), mes = venc.getMonth() + 1;
  let d = diaNoMes(ano, mes, cartao.fechamento);
  if (d >= venc) {
    if (--mes === 0) { mes = 12; ano--; }
    d = diaNoMes(ano, mes, cartao.fechamento);
  }
  return d;
}

/** Chave do vencimento de um cartão num mês ("2027-03" → "2027-03-05"). */
export function vencimentoNoMes(cartao, anoMes) {
  const [ano, mes] = anoMes.split("-").map(Number);
  return chave(diaNoMes(ano, mes, cartao.vencimento));
}

/**
 * Todas as faturas (pagas e por pagar), com as compras de cada uma.
 * @returns {Array<{cartao, venc, data, fecha, total, doApp, anterior, pago, situacao, compras}>}
 *   situacao: "paga" | "aberta" (ainda dá para comprar nela) | "fechada" | "atrasada"
 */
export function listarFaturas({ config, estado, hoje }) {
  const lista = [];
  // Assinaturas que ainda vão ser cobradas entram na fatura delas (como no "pode gastar"
  // e na aba Contas), para o valor bater nas duas telas.
  const previstas = assinaturasPrevistas({ config, hoje, ate: somarDias(hoje, 62) }); // só os próximos 2 meses
  for (const cartao of config.cartoes ?? []) {
    const prefixo = `fatura:${cartao.id}:`;
    const vencs = new Set(Object.keys(estado.faturas?.[cartao.id] ?? {}));
    for (const id of Object.keys(estado.pagos ?? {})) if (id.startsWith(prefixo)) vencs.add(id.slice(prefixo.length));
    const doCartao = previstas.filter((a) => a.cartaoId === cartao.id);
    for (const a of doCartao) vencs.add(a.venc);

    for (const venc of vencs) {
      const compras = [];
      for (const l of estado.lancamentos) {
        if (l.cartaoId !== cartao.id) continue;
        (l.parcelas ?? []).forEach((p, idx) => {
          if (p.fatura === venc) {
            compras.push({ id: l.id, data: l.data, nome: l.descricao || l.categoria, categoria: l.categoria,
                           parcela: idx + 1, de: l.parcelas.length, valor: p.valor });
          }
        });
      }
      const pago = estado.pagos?.[prefixo + venc] ?? null;
      let prevista = 0;
      if (!pago) for (const a of doCartao.filter((x) => x.venc === venc)) {
        prevista += a.valor;
        compras.push({ id: null, data: a.data, nome: a.nome, prevista: true, parcela: 1, de: 1, valor: a.valor });
      }
      // Paga, mas com compras que entraram depois: o que falta é o "resto".
      const resto = pago ? Math.max(0, estado.faturas?.[cartao.id]?.[venc] ?? 0) : 0;
      const total = pago ? (resto || pago.valor) : (estado.faturas?.[cartao.id]?.[venc] ?? 0) + prevista;
      const doApp = compras.reduce((s, c) => s + c.valor, 0);
      const anterior = pago ? (pago.anterior ?? 0) : (estado.faturasAnteriores?.[cartao.id]?.[venc] ?? 0);
      if (!pago && total <= 0 && compras.length === 0) continue;

      const data = lerChave(venc);
      const fecha = fechamentoDaFatura(cartao, data);
      const situacao = pago && !resto ? "paga" : data < hoje ? "atrasada" : hoje >= fecha ? "fechada" : "aberta";
      lista.push({ cartao, venc, data, fecha, total, doApp, anterior, pago, situacao, jaPago: resto ? pago.valor : 0,
                   compras: compras.sort((a, b) => a.data.localeCompare(b.data)) });
    }
  }
  return lista.sort((a, b) => a.venc.localeCompare(b.venc) || a.cartao.nome.localeCompare(b.cartao.nome));
}

/**
 * Lista "a pagar": as mesmas contas e faturas que entram no "pode gastar" (até `ate`),
 * as já pagas marcadas (pago: true) e guardar/investir do período atual.
 * Cada item tem o formato que marcarPago/desmarcarPago esperam.
 */
export function itensAPagar({ config, estado, hoje, ate }) {
  return eventosFuturos({ config, estado, hoje, ate, contarAntes: true, comPagos: true })
    .filter((e) => e.tipo === "conta" || e.tipo === "fatura" || e.tipo === "meta")
    .map((e) => ({ id: e.id, tipo: e.tipo === "meta" ? e.metaTipo : e.tipo, nome: e.nome, data: e.data, original: e.original,
                   valor: -e.valor, pago: Boolean(e.pago), atrasado: !e.pago && e.atrasado,
                   ...(e.tipo === "fatura" ? { cartaoId: e.cartaoId, venc: e.venc, total: -e.valor } : {}) }));
}

/**
 * Separa os itens pelo dinheiro que paga cada um: o período de cada pagamento
 * (do dia em que ele cai até a véspera do seguinte). O que está atrasado fica no atual.
 * @returns {Array<{ pagamento: {data, regra}, itens, total, falta }>}
 */
export function agruparPorPagamento({ config, hoje, ate, itens }) {
  const atual = pagamentoAtual(config.pagamentos, hoje);
  const periodos = [...(atual ? [atual] : []), ...pagamentosEntre(config.pagamentos, somarDias(hoje, 1), ate)]
    .map((p) => ({ pagamento: p, itens: [], total: 0, falta: 0 }));
  if (!periodos.length) return [];
  // Atrasadas de períodos que já acabaram: grupo próprio, no topo.
  const atrasadas = { pagamento: null, atrasadas: true, itens: [], total: 0, falta: 0 };
  for (const item of itens) {
    let g;
    if (item.atrasado && item.original < periodos[0].pagamento.data) g = atrasadas;
    else for (const p of periodos) if (!g || p.pagamento.data <= item.data) g = p;
    g.itens.push(item);
    g.total += item.total ?? item.valor;
    if (!item.pago) g.falta += item.total ?? item.valor;
  }
  return [atrasadas, ...periodos].filter((g) => g.itens.length);
}
