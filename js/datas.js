// datas.js — tudo o que é "calendário": dias úteis, feriados e regras de pagamento.
// São funções PURAS: recebem dados e devolvem um resultado, sem tocar na tela.
// Por isso dá para testá-las no Node (pasta testes/) sem abrir o navegador.

// ---------- Datas sem hora ----------
// O app só se importa com o DIA. Sempre criamos a data à meia-noite local,
// para o horário de verão / fuso nunca empurrar a data para o dia anterior.

/** Cria uma data. Atenção: mes vai de 1 a 12 (no JavaScript puro é de 0 a 11). */
export function criarData(ano, mes, dia) {
  return new Date(ano, mes - 1, dia);
}

/** Hoje, sem hora. */
export function hoje() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Soma (ou subtrai, se n for negativo) dias. */
export function somarDias(data, n) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate() + n);
}

/** Quantos dias de `a` até `b` (b - a). Usa UTC para não errar em horário de verão. */
export function diasEntre(a, b) {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

/** Último dia do mês (28, 29, 30 ou 31). O "dia 0" do mês seguinte é o último deste. */
export function ultimoDiaDoMes(ano, mes) {
  return new Date(ano, mes, 0).getDate();
}

/** Data → texto "2027-01-15". É o formato que guardamos no celular. */
export function chave(data) {
  const a = data.getFullYear();
  const m = String(data.getMonth() + 1).padStart(2, "0");
  const d = String(data.getDate()).padStart(2, "0");
  return `${a}-${m}-${d}`;
}

/** Texto "2027-01-15" → data. */
export function lerChave(texto) {
  const [a, m, d] = texto.split("-").map(Number);
  return criarData(a, m, d);
}

// ---------- Feriados nacionais ----------

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). Carnaval, Sexta-feira Santa
 *  e Corpus Christi mudam todo ano porque são contados a partir da Páscoa. */
export function pascoa(ano) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return criarData(ano, mes, dia);
}

const FIXOS = [
  "01-01", // Confraternização Universal
  "04-21", // Tiradentes
  "05-01", // Dia do Trabalho
  "09-07", // Independência
  "10-12", // Nossa Senhora Aparecida
  "11-02", // Finados
  "11-15", // Proclamação da República
  "11-20", // Consciência Negra (nacional desde 2024)
  "12-25", // Natal
];

const cacheFeriados = new Map();

/** Conjunto com as chaves ("2027-02-08"...) dos feriados nacionais do ano.
 *  Inclui Carnaval e Corpus Christi porque os bancos não abrem — e é o banco que
 *  decide se o dinheiro cai. Feriado da sua cidade/estado: use o ajuste manual. */
export function feriadosNacionais(ano) {
  if (cacheFeriados.has(ano)) return cacheFeriados.get(ano);
  const p = pascoa(ano);
  const lista = FIXOS.map((md) => `${ano}-${md}`);
  lista.push(
    chave(somarDias(p, -48)), // Carnaval (segunda)
    chave(somarDias(p, -47)), // Carnaval (terça)
    chave(somarDias(p, -2)),  // Sexta-feira Santa
    chave(somarDias(p, 60)),  // Corpus Christi
  );
  const conjunto = new Set(lista);
  cacheFeriados.set(ano, conjunto);
  return conjunto;
}

/** Dia útil = não é sábado, não é domingo e não é feriado nacional. */
export function ehDiaUtil(data) {
  const semana = data.getDay(); // 0 = domingo, 6 = sábado
  if (semana === 0 || semana === 6) return false;
  return !feriadosNacionais(data.getFullYear()).has(chave(data));
}

/** O n-ésimo dia útil do mês (ex.: 5º dia útil). */
export function enesimoDiaUtil(ano, mes, n) {
  let contador = 0;
  for (let dia = 1; dia <= ultimoDiaDoMes(ano, mes); dia++) {
    const data = criarData(ano, mes, dia);
    if (ehDiaUtil(data)) {
      contador++;
      if (contador === n) return data;
    }
  }
  return null; // mês sem tantos dias úteis (ex.: 25º dia útil)
}

/** Se a data não for dia útil, anda para trás (antecipa) ou para frente (adia). */
export function ajustarParaDiaUtil(data, modo) {
  if (modo === "mantem") return data;
  const passo = modo === "adia" ? 1 : -1;
  let d = data;
  while (!ehDiaUtil(d)) d = somarDias(d, passo);
  return d;
}

/** A primeira data >= `de` em que cai o "dia X" de um mês (dia 31 em mês curto = último dia). */
/**
 * Dia de vencimento de uma conta fixa num mês. A conta pode mudar de dia a partir de um
 * mês ("mudaEm": "2027-02", "diaNovo": 15): antes dele vale o dia antigo.
 */
export function diaDaConta(conta, ano, mes) {
  const am = `${ano}-${String(mes).padStart(2, "0")}`;
  return conta.mudaEm && conta.diaNovo && am >= conta.mudaEm ? conta.diaNovo : conta.dia;
}

/** Próximo vencimento da conta a partir de `de` (respeita a mudança de dia). */
export function proximoVencimentoDaConta(conta, de) {
  for (let i = 0; i < 3; i++) {
    const m = new Date(de.getFullYear(), de.getMonth() + i, 1);
    const ano = m.getFullYear(), mes = m.getMonth() + 1;
    const data = criarData(ano, mes, Math.min(diaDaConta(conta, ano, mes), ultimoDiaDoMes(ano, mes)));
    if (data >= de) return data;
  }
  return null;
}

export function proximoDiaDoMes(dia, de) {
  for (let i = 0; i < 3; i++) {
    const inicioDoMes = new Date(de.getFullYear(), de.getMonth() + i, 1);
    const ano = inicioDoMes.getFullYear();
    const mes = inicioDoMes.getMonth() + 1;
    const data = criarData(ano, mes, Math.min(dia, ultimoDiaDoMes(ano, mes)));
    if (data >= de) return data;
  }
  return null;
}

// ---------- Regras de pagamento ----------
// Uma regra descreve QUANDO um pagamento cai, e não uma data fixa. Exemplo:
// {
//   id: "salario", nome: "Salário", valor: 180000,   // valor em CENTAVOS
//   tipo: "ultimo_dia",        // "dia_fixo" | "ultimo_dia" | "dia_util" | "semanal"
//   dia: 15,                   // só no tipo dia_fixo
//   n: 5,                      // só no tipo dia_util (5º dia útil)
//   aCadaSemanas: 1,           // só no tipo semanal (1 = toda semana, 2 = a cada 15 dias)
//   seNaoForDiaUtil: "antecipa", // "antecipa" | "adia" | "mantem"
//   inicio: "2027-01-01",      // vale a partir de...  (no semanal: a data do 1º pagamento)
//   fim: null,                 // ...até (null = sem fim). Trocou de emprego? Preencha.
//   ajustes: { "2027-04-30": "2027-04-29" }  // "este mês caiu em outro dia"
// }

/** Data calculada da regra num mês, ANTES do ajuste manual (só para os tipos mensais). */
function dataMensal(regra, ano, mes) {
  if (regra.tipo === "dia_util") return enesimoDiaUtil(ano, mes, regra.n);
  let bruta;
  if (regra.tipo === "ultimo_dia") {
    bruta = criarData(ano, mes, ultimoDiaDoMes(ano, mes));
  } else {
    // dia_fixo: "dia 31" em fevereiro vira o último dia de fevereiro
    bruta = criarData(ano, mes, Math.min(regra.dia, ultimoDiaDoMes(ano, mes)));
  }
  return ajustarParaDiaUtil(bruta, regra.seNaoForDiaUtil ?? "antecipa");
}

/** Está dentro do "vale de / até" da regra? */
function dentroDaVigencia(regra, data) {
  const k = chave(data);
  if (regra.inicio && k < regra.inicio) return false; // texto "AAAA-MM-DD" compara certinho
  if (regra.fim && k > regra.fim) return false;
  return true;
}

/** Aplica o ajuste manual "este mês caiu em outro dia", se existir. */
function aplicarAjuste(regra, data) {
  const novo = regra.ajustes?.[chave(data)];
  return novo ? lerChave(novo) : data;
}

/** Todos os pagamentos de uma lista de regras entre `de` e `ate` (inclusive), em ordem.
 *  Cada item: { data (a final), original (a calculada, antes do ajuste manual), regra }.
 *  `original` é a chave usada em regra.ajustes. */
export function pagamentosEntre(regras, de, ate) {
  const resultado = [];
  for (const regra of regras) {
    if (regra.tipo === "semanal") {
      const passo = 7 * (regra.aCadaSemanas ?? 1);
      let d = lerChave(regra.inicio);
      while (d <= ate) {
        if (dentroDaVigencia(regra, d)) {
          const calculada = ajustarParaDiaUtil(d, regra.seNaoForDiaUtil ?? "antecipa");
          const final = aplicarAjuste(regra, calculada);
          if (final >= de && final <= ate) resultado.push({ data: final, original: calculada, regra });
        }
        d = somarDias(d, passo);
      }
    } else {
      // Olha um mês antes e um depois: antecipar/adiar pode cruzar a virada do mês.
      let ano = de.getFullYear();
      let mes = de.getMonth(); // mês anterior (getMonth é 0–11, nosso mes é 1–12)
      if (mes === 0) { mes = 12; ano--; }
      // Até um mês depois de `ate` (em dezembro, isso é janeiro do ano seguinte).
      const fim = ate.getFullYear() * 12 + ate.getMonth() + 2;
      while (ano * 12 + mes <= fim) {
        const calculada = dataMensal(regra, ano, mes);
        if (calculada && dentroDaVigencia(regra, calculada)) {
          const final = aplicarAjuste(regra, calculada);
          if (final >= de && final <= ate) resultado.push({ data: final, original: calculada, regra });
        }
        mes++;
        if (mes === 13) { mes = 1; ano++; }
      }
    }
  }
  return resultado.sort((a, b) => a.data - b.data);
}

/** O próximo pagamento DEPOIS de `data`. No dia do pagamento, o dinheiro novo já
 *  chegou: então hoje ser dia de pagamento significa que o "próximo" é o seguinte. */
export function proximoPagamento(regras, data) {
  const lista = pagamentosEntre(regras, somarDias(data, 1), somarDias(data, 400));
  return lista[0] ?? null;
}

/** O pagamento mais recente até `data` (inclusive): é ele que "abriu" o período atual. */
export function pagamentoAtual(regras, data) {
  const lista = pagamentosEntre(regras, somarDias(data, -400), data);
  return lista.at(-1) ?? null;
}
