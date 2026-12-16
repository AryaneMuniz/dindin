// pagar.js — a pergunta "paguei" usada em mais de uma tela (aba Pagar e aviso da tela Hoje):
// valor pago (dá para mudar: luz e água mudam todo mês) e se tira do saldo agora.

import { marcarPago } from "./acoes.js";
import { paraCentavos, paraCampo } from "./dinheiro.js";

/** HTML da pergunta para o item de índice i. */
export function perguntaHtml(item, i) {
  const v = item.total ?? item.valor;
  return `
          <div class="pergunta">
            <label>Valor pago<input name="valorPago" inputmode="decimal" value="${paraCampo(v)}"></label>
            <p>Tirar do saldo agora?</p>
            <div class="botoes">
              <button type="button" class="primario" data-pagar="sim" data-i="${i}">Sim, paguei agora</button>
              <button type="button" class="secundario" data-pagar="nao" data-i="${i}">Não, já saiu</button>
            </div>
            <button type="button" class="link pequeno" data-pagar="cancelar">cancelar</button>
          </div>`;
}

/**
 * Resposta da pergunta (botão com data-pagar). Devolve o novo { config, estado },
 * ou null se foi "cancelar".
 */
export function responder({ botao, itens, config, estado, hoje }) {
  const resposta = botao.dataset.pagar;
  if (resposta === "cancelar") return null;
  const item = itens[Number(botao.dataset.i)];
  const campo = botao.closest(".pergunta").querySelector('[name="valorPago"]');
  const pago = paraCentavos(campo.value) ?? (item.total ?? item.valor);
  return marcarPago({ config, estado, item: { ...item, valor: pago, ...(item.tipo === "fatura" ? { total: pago } : {}) },
                      hoje, descontar: resposta === "sim" });
}
