// trava.js — bloqueio com Face ID (ou o código do iPhone).
//
// Como funciona sem servidor: o app cria uma "chave de acesso" (passkey) guardada no
// próprio iPhone (Chaves do iCloud). Para destravar, pede ao iPhone para usar essa
// chave — e o iPhone só deixa depois do Face ID ou do código. Nenhum dado sai do celular.
// É uma proteção contra "dar uma olhadinha", não um cofre: os dados continuam no aparelho.

import { esc } from "./ui.js";

const CHAVE = "dindin.trava";
const aleatorio = (n) => crypto.getRandomValues(new Uint8Array(n));
const paraTexto = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deTexto = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

export const travaLigada = () => Boolean(localStorage.getItem(CHAVE));

/** Dá para usar Face ID/digital neste aparelho? */
export async function temBiometria() {
  try { return Boolean(await globalThis.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.()); }
  catch { return false; }
}

/** Liga: cria a chave de acesso (o iPhone pede o Face ID para criar). */
export async function ligarTrava() {
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: aleatorio(32),
    rp: { name: "dindin" },
    user: { id: aleatorio(16), name: "dindin", displayName: "dindin" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
    timeout: 60000,
  } });
  localStorage.setItem(CHAVE, paraTexto(cred.rawId));
}

export function desligarTrava() { localStorage.removeItem(CHAVE); }

/** Pede o Face ID. true = é você. */
export async function destravar() {
  const id = localStorage.getItem(CHAVE);
  if (!id) return true;
  try {
    await navigator.credentials.get({ publicKey: {
      challenge: aleatorio(32),
      allowCredentials: [{ type: "public-key", id: deTexto(id) }],
      userVerification: "required",
      timeout: 60000,
    } });
    return true;
  } catch { return false; }
}

/**
 * Tela de bloqueio. O Face ID só pode ser pedido depois de um toque (regra do iPhone),
 * por isso o botão. Depois de errar, aparece a saída: desligar o bloqueio (os dados
 * continuam; serve para quando a chave de acesso foi apagada do iPhone).
 */
export function mostrarTrava(raiz, aoDestravar) {
  let falhas = 0;
  const desenhar = (msg = "") => {
    raiz.innerHTML = `
      <section class="trava">
        <img src="icones/icone-192.png" alt="" width="72" height="72">
        <h1>dindin</h1>
        <button type="button" class="primario" data-acao="destravar">Destravar</button>
        ${msg ? `<p class="pequeno apagado">${esc(msg)}</p>` : ""}
        ${falhas >= 2 ? '<button type="button" class="link pequeno" data-acao="sem-trava">Não consigo destravar</button>' : ""}
      </section>`;
  };
  raiz.onclick = async (e) => {
    const acao = e.target.closest("[data-acao]")?.dataset.acao;
    if (acao === "destravar") {
      if (await destravar()) { raiz.onclick = null; return aoDestravar(); }
      falhas++;
      desenhar("Não deu. Tente de novo.");
    }
    if (acao === "sem-trava" && confirm("Desligar o bloqueio com Face ID? Seus dados continuam aqui. Dá para ligar de novo em Ajustes.")) {
      desligarTrava();
      raiz.onclick = null;
      aoDestravar();
    }
  };
  desenhar();
}
