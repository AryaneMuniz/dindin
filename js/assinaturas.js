// assinaturas.js — cobranças que se repetem todo mês no cartão (streaming, academia...).
// Cadastradas em Ajustes → Assinaturas: { id, nome, valor, cartaoId, dia, categoria, desde }.
//
// Duas coisas:
//   1. Quando o dia da cobrança chega, ela vira um lançamento de verdade (no crédito, 1x),
//      sozinha, na próxima vez que o app abrir. Fica anotado em estado.assinaturasFeitas
//      ("id:2027-01"): se a pessoa apagar o lançamento, ele não volta.
//   2. As cobranças que ainda vão acontecer entram nas faturas futuras da conta
//      (pode gastar e Futuro), sem virar lançamento antes da hora.

import { criarData, chave, lerChave, ultimoDiaDoMes } from "./datas.js";
import { vencimentoDaCompra } from "./cartoes.js";
import { adicionarLancamento } from "./lancamentos.js";

const diaNoMes = (ano, mes, dia) => criarData(ano, mes, Math.min(dia, ultimoDiaDoMes(ano, mes)));

/** Datas de cobrança de uma assinatura entre `de` e `ate` (inclusive), a partir de `desde`. */
function cobrancas(a, de, ate) {
  const inicio = a.desde ? lerChave(a.desde) : de;
  const lista = [];
  let ano = de.getFullYear(), mes = de.getMonth() + 1;
  for (;;) {
    const d = diaNoMes(ano, mes, a.dia);
    if (d > ate) break;
    if (d >= de && d >= inicio) lista.push(d);
    if (++mes === 13) { mes = 1; ano++; }
  }
  return lista;
}

const valida = (a, config) => a.valor > 0 && (config.cartoes ?? []).some((c) => c.id === a.cartaoId);

/** Lança as cobranças que já chegaram (até hoje) e ainda não foram lançadas. */
export function lancarAssinaturas({ config, estado, hoje }) {
  let est = estado;
  for (const a of config.assinaturas ?? []) {
    if (!valida(a, config)) continue;
    const de = a.desde ? lerChave(a.desde) : hoje;
    for (const d of cobrancas(a, de, hoje)) {
      const k = `${a.id}:${chave(d).slice(0, 7)}`;
      if (est.assinaturasFeitas?.[k]) continue;
      est = adicionarLancamento({ config, estado: est, dados: {
        id: `ass:${k}`, tipo: "gasto", forma: "credito", cartaoId: a.cartaoId, nParcelas: 1,
        data: chave(d), valor: a.valor, categoria: a.categoria || "Outros", descricao: a.nome,
        assinatura: a.id, criadoEm: new Date().toISOString(),
      } });
      est.assinaturasFeitas = { ...(est.assinaturasFeitas ?? {}), [k]: true };
    }
  }
  return est;
}

/** Cobranças que ainda vão acontecer (de amanhã até `ate`), já na fatura em que caem. */
export function assinaturasPrevistas({ config, hoje, ate }) {
  const amanha = criarData(hoje.getFullYear(), hoje.getMonth() + 1, hoje.getDate() + 1);
  const lista = [];
  for (const a of config.assinaturas ?? []) {
    if (!valida(a, config)) continue;
    const cartao = config.cartoes.find((c) => c.id === a.cartaoId);
    for (const d of cobrancas(a, amanha, ate)) {
      lista.push({ cartaoId: a.cartaoId, venc: chave(vencimentoDaCompra(cartao, d)), valor: a.valor, nome: a.nome, data: chave(d) });
    }
  }
  return lista;
}
