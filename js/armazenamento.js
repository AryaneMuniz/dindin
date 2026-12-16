// armazenamento.js — guarda e lê os dados no próprio aparelho (localStorage).
//
// localStorage é uma "gavetinha" do navegador, separada por site: só o dindin,
// neste navegador, neste aparelho, enxerga. Nada vai para o GitHub nem para servidor.
// Ela só guarda TEXTO, então transformamos os objetos em JSON para salvar.
//
// São duas gavetas:
//   config → o que a pessoa ESCOLHEU (pagamentos, cartões, contas, metas, categorias)
//   estado → o que ACONTECEU (saldo, contas marcadas como pagas, pagamentos recebidos)

import { hoje, chave } from "./datas.js";
import { faturaAtual } from "./cartoes.js";

const CHAVE_CONFIG = "dindin.config";
const CHAVE_ESTADO = "dindin.estado";
export const VERSAO = 1;

function ler(chave) {
  try {
    return JSON.parse(localStorage.getItem(chave));
  } catch {
    return null; // texto estragado: tratamos como "não existe"
  }
}

export function estadoVazio() {
  return {
    saldo: { valor: 0, em: null }, pagos: {}, recebidos: {}, reserva: 0, investido: 0,
    lancamentos: [], // gastos e entradas (Etapa 3)
    faturas: {},     // { cartaoId: { "2027-01-10": valorEmCentavos } } — total de cada fatura
    faturasAnteriores: {}, // mesma forma: a parte de cada fatura que é de ANTES do app
  };
}

/** Etapa 2 guardava o valor da fatura no cartão (config.cartoes[].fatura).
 *  Agora cada fatura fica no estado, pelo vencimento. Esta função muda o formato
 *  antigo para o novo uma única vez, sem perder o valor que a pessoa digitou. */
export function migrar(config, estado, hoje) {
  let mudou = false;
  for (const cartao of config?.cartoes ?? []) {
    if (!("fatura" in cartao)) continue;
    if (cartao.fatura > 0) {
      estado.faturas[cartao.id] ??= {};
      estado.faturas[cartao.id][faturaAtual(cartao, hoje)] = cartao.fatura;
    }
    delete cartao.fatura;
    mudou = true;
  }
  return mudou;
}

/** Antes de existir "faturasAnteriores", todo valor de fatura que não veio de um
 *  lançamento do app era o digitado na configuração. Reconstrói essa parte. */
export function migrarAnteriores(estado) {
  const doApp = {};
  for (const l of estado.lancamentos ?? []) {
    for (const p of l.parcelas ?? []) {
      doApp[l.cartaoId] ??= {};
      doApp[l.cartaoId][p.fatura] = (doApp[l.cartaoId][p.fatura] ?? 0) + p.valor;
    }
  }
  estado.faturasAnteriores = {};
  for (const [cartaoId, faturas] of Object.entries(estado.faturas ?? {})) {
    for (const [venc, total] of Object.entries(faturas)) {
      const anterior = total - (doApp[cartaoId]?.[venc] ?? 0);
      if (anterior > 0) (estado.faturasAnteriores[cartaoId] ??= {})[venc] = anterior;
    }
  }
}

/** Desde quando a pessoa usa o app (para saber o que pode estar "atrasado"). Para quem
 *  já usava antes de existir esse campo: a data mais antiga que o app registrou. */
export function descobrirUsaDesde(estado, hojeData) {
  const datas = [
    estado.saldo?.em,
    ...(estado.lancamentos ?? []).map((l) => l.data),
    ...Object.values(estado.pagos ?? {}).map((p) => p.em),
    ...Object.values(estado.recebidos ?? {}).map((r) => r.em),
  ].filter(Boolean);
  return datas.length ? datas.sort()[0] : chave(hojeData);
}

/** Devolve { config, estado }. config = null quer dizer: primeiro acesso. */
export function carregar() {
  const config = ler(CHAVE_CONFIG);
  const salvo = ler(CHAVE_ESTADO);
  const estado = { ...estadoVazio(), ...(salvo ?? {}) };
  let mudou = false;
  if (salvo && !salvo.faturasAnteriores) { migrarAnteriores(estado); mudou = true; }
  if (salvo && !salvo.usaDesde) { estado.usaDesde = descobrirUsaDesde(estado, hoje()); mudou = true; }
  if (migrar(config, estado, hoje()) || mudou) {
    salvarConfig(config);
    salvarEstado(estado);
  }
  return { config, estado };
}

export function salvarConfig(config) {
  localStorage.setItem(CHAVE_CONFIG, JSON.stringify({ ...config, versao: VERSAO }));
}

export function salvarEstado(estado) {
  localStorage.setItem(CHAVE_ESTADO, JSON.stringify(estado));
}

/** Pacote de backup: tudo num objeto só, para baixar como arquivo .json. */
export function exportar() {
  const { config, estado } = carregar();
  return { app: "dindin", versao: VERSAO, exportadoEm: new Date().toISOString(), config, estado };
}

/** Restaura um backup. Confere se o arquivo é mesmo do dindin antes de gravar. */
export function importar(pacote) {
  if (pacote?.app !== "dindin" || !pacote.config) {
    throw new Error("Esse arquivo não é um backup do dindin.");
  }
  salvarConfig(pacote.config);
  salvarEstado({ ...estadoVazio(), ...(pacote.estado ?? {}) });
}

/** Faz tempo sem backup? 30 dias desde o último; quem nunca baixou, 7 dias depois de
 *  começar. "Depois" (backupAdiado) cala o aviso por 7 dias. */
export function precisaBackup(estado, hojeData) {
  const dias = (k) => Math.round((hojeData - new Date(`${k}T00:00:00`)) / 86400000);
  if (estado.backupAdiado && dias(estado.backupAdiado) < 7) return false;
  if (estado.ultimoBackup) return dias(estado.ultimoBackup) >= 30;
  return Boolean(estado.usaDesde) && dias(estado.usaDesde) >= 7;
}

/**
 * Backup: no iPhone abre o "compartilhar" (dá para escolher Salvar em Arquivos → iCloud
 * Drive, e o backup fica na nuvem). Onde não dá, baixa o arquivo. Anota a data, para o
 * lembrete saber. Devolve false se a pessoa cancelou.
 */
export async function baixarBackup() {
  const nome = `dindin-backup-${chave(hoje())}.json`;
  const texto = JSON.stringify(exportar(), null, 2);
  const arquivo = typeof File === "function" ? new File([texto], nome, { type: "application/json" }) : null;
  if (arquivo && navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo] }); }
    catch (e) { if (e.name === "AbortError") return false; baixarArquivo(texto, nome); }
  } else baixarArquivo(texto, nome);
  const { estado } = carregar();
  salvarEstado({ ...estado, ultimoBackup: chave(hoje()), backupAdiado: null });
  return true;
}

function baixarArquivo(texto, nome) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([texto], { type: "application/json" }));
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function apagarTudo() {
  localStorage.removeItem(CHAVE_CONFIG);
  localStorage.removeItem(CHAVE_ESTADO);
}
