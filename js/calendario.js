// calendario.js — arquivo de calendário (.ics) com os vencimentos, para o Calendário do
// iPhone avisar (o app no GitHub Pages não consegue mandar notificação sozinho).
// Um evento que se repete todo mês para cada conta fixa e cada cartão, com alarme na
// véspera às 9h. Sem valores (eles mudam e o calendário pode sincronizar com a nuvem).

const ics = (t) => String(t).replace(/([\\,;])/g, "\\$1").replace(/\n/g, "\\n");

/** Dia 29, 30 e 31 não existem em todo mês. "O último entre 28 e o dia" (BYSETPOS=-1):
 *  dia 30 cai no 30 (não no 31) e, em fevereiro, no último dia. */
const regraDoDia = (dia) => (dia >= 29
  ? `BYMONTHDAY=${Array.from({ length: dia - 27 }, (_, i) => 28 + i).join(",")};BYSETPOS=-1`
  : `BYMONTHDAY=${dia}`);

function evento({ uid, titulo, dia, hoje }) {
  // Começa no próximo vencimento (este mês, se ainda não passou).
  const ano = hoje.getFullYear(), mes = hoje.getMonth() + 1;
  const ultimo = new Date(ano, mes, 0).getDate();
  const diaReal = Math.min(dia, ultimo);
  const inicio = diaReal >= hoje.getDate() ? new Date(ano, mes - 1, diaReal) : new Date(ano, mes, Math.min(dia, new Date(ano, mes + 1, 0).getDate()));
  const d = `${inicio.getFullYear()}${String(inicio.getMonth() + 1).padStart(2, "0")}${String(inicio.getDate()).padStart(2, "0")}`;
  const fim = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 1);
  const df = `${fim.getFullYear()}${String(fim.getMonth() + 1).padStart(2, "0")}${String(fim.getDate()).padStart(2, "0")}`;
  return [
    "BEGIN:VEVENT",
    `UID:${uid}@dindin`,
    `DTSTAMP:${d}T120000Z`,
    `DTSTART;VALUE=DATE:${d}`,
    `DTEND;VALUE=DATE:${df}`,
    `RRULE:FREQ=MONTHLY;${regraDoDia(dia)}`,
    `SUMMARY:${ics(titulo)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${ics(titulo)}`,
    "TRIGGER:-PT15H", // dia do vencimento à 0h menos 15h = véspera às 9h
    "END:VALARM",
    "END:VEVENT",
  ].join("\r\n");
}

/** Texto do arquivo .ics com contas fixas e cartões. */
export function gerarIcs({ config, hoje }) {
  const eventos = [
    ...(config.contasFixas ?? []).map((c) => evento({ uid: `conta-${c.id}`, titulo: `Vence: ${c.nome}`, dia: c.diaNovo ?? c.dia, hoje })),
    ...(config.cartoes ?? []).map((c) => evento({ uid: `cartao-${c.id}`, titulo: `Vence a fatura: ${c.nome}`, dia: c.vencimento, hoje })),
  ];
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//dindin//lembretes//PT", "CALSCALE:GREGORIAN", ...eventos, "END:VCALENDAR", ""].join("\r\n");
}

/** Baixa o arquivo (no iPhone, abre o "Adicionar ao Calendário"). */
export function baixarIcs({ config, hoje }) {
  const blob = new Blob([gerarIcs({ config, hoje })], { type: "text/calendar" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "dindin-lembretes.ics";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
