// planilha.js — exporta os lançamentos num CSV que abre no Excel, Numbers e Google Planilhas.
// Jeito brasileiro: separador ";" e vírgula nos centavos (o Excel em português entende sozinho).

/** Põe aspas quando o texto tem ; " ou quebra de linha (regra do CSV). */
const celula = (v) => {
  const t = String(v ?? "");
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const valorBr = (centavos) => (centavos / 100).toFixed(2).replace(".", ",");
const dataBr = (k) => k.split("-").reverse().join("/");

/** Texto do CSV: um lançamento por linha, do mais antigo ao mais novo. */
export function gerarCsv({ config, estado }) {
  const cartoes = new Map((config.cartoes ?? []).map((c) => [c.id, c.nome]));
  const linhas = [["Data", "Tipo", "Categoria", "Descrição", "Forma", "Cartão", "Parcelas", "Valor"]];
  const lista = [...(estado.lancamentos ?? [])].sort((a, b) => a.data.localeCompare(b.data));
  for (const l of lista) {
    const gasto = l.tipo === "gasto";
    linhas.push([
      dataBr(l.data),
      gasto ? "Gasto" : "Entrada",
      gasto ? l.categoria ?? "" : "",
      l.descricao ?? "",
      gasto ? (l.forma === "credito" ? "Crédito" : "Débito/Pix") : "",
      l.forma === "credito" ? cartoes.get(l.cartaoId) ?? "" : "",
      l.forma === "credito" ? (l.parcelas?.length ?? 1) : "",
      (gasto ? "-" : "") + valorBr(l.valor),
    ]);
  }
  // ﻿ no começo: avisa o Excel que o arquivo é UTF-8 (senão "Saúde" vira "SaÃºde").
  return "﻿" + linhas.map((l) => l.map(celula).join(";")).join("\r\n");
}

/** Compartilha (iPhone: Salvar em Arquivos, mandar no WhatsApp...) ou baixa. */
export async function baixarCsv({ config, estado, hoje }) {
  const nome = `dindin-lancamentos-${hoje}.csv`;
  const texto = gerarCsv({ config, estado });
  const arquivo = new File([texto], nome, { type: "text/csv" });
  if (navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo] }); return true; }
    catch (e) { if (e.name === "AbortError") return false; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([texto], { type: "text/csv" }));
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return true;
}
