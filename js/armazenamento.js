// armazenamento.js — guarda e lê os dados no próprio aparelho (localStorage).
//
// localStorage é uma "gavetinha" do navegador, separada por site: só o dindin,
// neste navegador, neste aparelho, enxerga. Nada vai para o GitHub nem para servidor.
// Ela só guarda TEXTO, então transformamos os objetos em JSON para salvar.
//
// São duas gavetas:
//   config → o que a pessoa ESCOLHEU (pagamentos, cartões, contas, metas, categorias)
//   estado → o que ACONTECEU (saldo, contas marcadas como pagas, pagamentos recebidos)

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
  return { saldo: { valor: 0, em: null }, pagos: {}, recebidos: {}, reserva: 0, investido: 0 };
}

/** Devolve { config, estado }. config = null quer dizer: primeiro acesso. */
export function carregar() {
  const config = ler(CHAVE_CONFIG);
  const estado = { ...estadoVazio(), ...(ler(CHAVE_ESTADO) ?? {}) };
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

export function apagarTudo() {
  localStorage.removeItem(CHAVE_CONFIG);
  localStorage.removeItem(CHAVE_ESTADO);
}
