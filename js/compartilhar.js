// compartilhar.js — o resumo do mês vira uma imagem (para mandar no WhatsApp ou guardar).
// Desenha num <canvas> (uma "tela de pintura" do navegador) e abre o compartilhar do
// iPhone. Onde não dá para compartilhar arquivo, baixa a imagem.

import { reais } from "./dinheiro.js";

const COR = { fundo: "#14161b", cartao: "#1f222a", texto: "#f2f3f5", apagado: "#9aa1ad", ok: "#7dd8a5", barra: "#2c303a" };

/**
 * @param titulo     "dezembro de 2026"
 * @param linhas     [["Entrou", 300000], ["Gastou", 180000], ...]
 * @param destaque   ["Economia", "18%"]
 * @param categorias [["Mercado", 50000], ...] (as maiores primeiro)
 */
export async function compartilharResumo({ titulo, linhas, destaque, categorias }) {
  const L = 1080, A = 1350, m = 80;
  const c = Object.assign(document.createElement("canvas"), { width: L, height: A });
  const g = c.getContext("2d");
  const fonte = (peso, tam) => `${peso} ${tam}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const texto = (t, x, y, { peso = 400, tam = 40, cor = COR.texto, alinhar = "left" } = {}) => {
    g.font = fonte(peso, tam); g.fillStyle = cor; g.textAlign = alinhar; g.fillText(t, x, y);
  };
  const caixa = (x, y, w, h, r, cor) => { g.fillStyle = cor; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };

  g.fillStyle = COR.fundo; g.fillRect(0, 0, L, A);
  texto("dindin", m, 120, { peso: 800, tam: 44, cor: COR.ok });
  texto(titulo, m, 200, { peso: 700, tam: 64 });

  // destaque (economia do mês)
  caixa(m, 250, L - 2 * m, 200, 36, COR.cartao);
  texto(destaque[0], m + 48, 325, { tam: 38, cor: COR.apagado });
  texto(destaque[1], m + 48, 415, { peso: 800, tam: 84, cor: COR.ok });

  // linhas do resumo
  let y = 540;
  for (const [nome, v] of linhas) {
    texto(nome, m, y, { tam: 40, cor: COR.apagado });
    texto(reais(v), L - m, y, { peso: 700, tam: 40, alinhar: "right" });
    y += 70;
  }

  // maiores categorias, com barra
  if (categorias.length) {
    y += 40;
    texto("Onde mais gastei", m, y, { peso: 700, tam: 42 });
    y += 30;
    const maior = Math.max(1, ...categorias.map(([, v]) => v));
    for (const [nome, v] of categorias.slice(0, 4)) {
      y += 70;
      texto(nome, m, y, { tam: 36 });
      texto(reais(v), L - m, y, { peso: 600, tam: 36, alinhar: "right" });
      caixa(m, y + 18, L - 2 * m, 14, 7, COR.barra);
      caixa(m, y + 18, Math.max(14, (L - 2 * m) * (v / maior)), 14, 7, COR.ok);
    }
  }

  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  const arquivo = new File([blob], `dindin-${titulo.replace(/\s+/g, "-")}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo] }); } catch { /* cancelou */ }
    return;
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: arquivo.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
