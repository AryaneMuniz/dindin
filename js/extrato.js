// extrato.js — conferir o app com o extrato do banco. Funções puras.
//   lerExtrato: lê o arquivo que o banco exporta (OFX, ou CSV) → [{ data, valor, descricao }]
//               valor em centavos: negativo = saiu, positivo = entrou
//   conferir:   o que está no banco e NÃO está no app (pela data ±2 dias e o valor)
//
// Só lê o arquivo aqui no celular: nada é enviado para lugar nenhum.

import { chave, lerChave, somarDias } from "./datas.js";

/** "1.234,56" / "-12.50" / "R$ -8,00" → centavos */
function centavos(t) {
  let s = String(t).replace(/[^\d,.\-−]/g, "").replace("−", "-");
  if (s.includes(",") && s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** "16/12/2026", "2026-12-16", "20261216" → "2026-12-16" */
function data(t) {
  const s = String(t).trim();
  let m;
  if ((m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/))) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

function lerOfx(texto) {
  const lista = [];
  for (const bloco of texto.split(/<STMTTRN>/i).slice(1)) {
    const campo = (nome) => bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, "i"))?.[1]?.trim();
    const d = data(campo("DTPOSTED") ?? ""), v = centavos(campo("TRNAMT") ?? "");
    if (d && v != null) lista.push({ data: d, valor: v, descricao: campo("MEMO") || campo("NAME") || "" });
  }
  return lista;
}

/** CSV de banco: acha as colunas de data, valor e descrição pelo nome do cabeçalho. */
function lerCsv(texto) {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) return [];
  const sep = (linhas[0].match(/;/g) ?? []).length > (linhas[0].match(/,/g) ?? []).length ? ";" : ",";
  const partir = (l) => {
    const out = []; let atual = "", aspas = false;
    for (const ch of l) {
      if (ch === '"') aspas = !aspas;
      else if (ch === sep && !aspas) { out.push(atual); atual = ""; }
      else atual += ch;
    }
    out.push(atual);
    return out.map((c) => c.trim());
  };
  const cab = partir(linhas[0]).map((c) => c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase());
  const col = (...nomes) => cab.findIndex((c) => nomes.some((n) => c.includes(n)));
  const iData = col("data", "date"), iValor = col("valor", "amount", "quantia");
  const iDesc = col("descri", "historico", "title", "lancamento", "estabelecimento");
  if (iData < 0 || iValor < 0) return [];
  return linhas.slice(1).map(partir).map((c) => ({
    data: data(c[iData] ?? ""), valor: centavos(c[iValor] ?? ""), descricao: iDesc >= 0 ? c[iDesc] ?? "" : "",
  })).filter((t) => t.data && t.valor != null && t.valor !== 0);
}

export function lerExtrato(texto, nomeArquivo = "") {
  if (/\.ofx$/i.test(nomeArquivo) || /<OFX>|<STMTTRN>/i.test(texto)) return lerOfx(texto);
  return lerCsv(texto);
}

/**
 * O que saiu/entrou na conta e o app não sabe. Do app conta: gastos no débito,
 * entradas, contas/faturas pagas tirando do saldo e pagamentos confirmados.
 * Cada movimento do app "casa" com um só do banco (mesmo valor, data ±2 dias).
 */
export function conferir({ estado, transacoes }) {
  const doApp = [];
  for (const l of estado.lancamentos ?? []) {
    if (l.tipo === "entrada") doApp.push({ data: l.data, valor: l.valor });
    else if (l.forma !== "credito") doApp.push({ data: l.data, valor: -l.valor });
  }
  for (const p of Object.values(estado.pagos ?? {})) {
    const v = p.descontado ?? (p.descontou !== false ? p.valor : 0);
    if (v > 0 && p.em) doApp.push({ data: p.em, valor: -v });
  }
  for (const r of Object.values(estado.recebidos ?? {})) if (r.valor > 0 && r.em) doApp.push({ data: r.em, valor: r.valor });

  const usado = new Set();
  const perto = (a, b) => Math.abs(lerChave(a) - lerChave(b)) <= 2 * 86400000;
  const faltam = [];
  for (const t of [...transacoes].sort((a, b) => a.data.localeCompare(b.data))) {
    const i = doApp.findIndex((x, n) => !usado.has(n) && x.valor === t.valor && perto(x.data, t.data));
    if (i >= 0) usado.add(i);
    else faltam.push(t);
  }
  return faltam;
}

/** Só o período em que o app já era usado (antes disso, tudo "faltaria"). */
export const desdeQueUsa = (transacoes, estado) => {
  const desde = estado.usaDesde ?? chave(somarDias(new Date(), -60));
  return transacoes.filter((t) => t.data >= desde);
};
