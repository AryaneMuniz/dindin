// sw.js — o "service worker": um ajudante que o navegador roda por trás do app.
// Ele guarda uma cópia dos arquivos do app no celular. Assim o dindin abre mesmo
// sem internet (no metrô, no avião). Ele NÃO mexe nos seus dados (esses ficam no
// localStorage); só guarda o CÓDIGO e o visual.
//
// Estratégia "rede primeiro": tenta buscar a versão mais nova no GitHub Pages;
// se não tiver internet, usa a cópia guardada. Assim as atualizações chegam sozinhas.

const CACHE = "dindin-v38"; // mudou a lista de arquivos? suba o número

const ARQUIVOS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/estilo.css",
  "./js/app.js",
  "./js/inicio.js",
  "./js/tema.js",
  "./js/categorias.js",
  "./js/planilha.js",
  "./js/configuracao.js",
  "./js/secoes.js",
  "./js/datas.js",
  "./js/calculo.js",
  "./js/compromissos.js",
  "./js/acoes.js",
  "./js/dinheiro.js",
  "./js/armazenamento.js",
  "./js/ui.js",
  "./js/cartoes.js",
  "./js/lancamentos.js",
  "./js/lancar.js",
  "./js/gastos.js",
  "./js/projecao.js",
  "./js/faturas.js",
  "./js/futuro.js",
  "./js/contas.js",
  "./js/pagar.js",
  "./js/rapido.js",
  "./js/grafico.js",
  "./js/icones.js",
  "./js/assinaturas.js",
  "./js/calendario.js",
  "./js/movimento.js",
  "./js/sugestao.js",
  "./js/trava.js",
  "./js/compartilhar.js",
  "./js/devem.js",
  "./js/extrato.js",
  "./js/resumo.js",
  "./icones/icone-192.png",
  "./icones/icone-512.png",
];

// Instalação: baixa e guarda todos os arquivos.
self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: "reload" })))));
  self.skipWaiting(); // a versão nova passa a valer sem esperar fechar o app
});

// Ativação: apaga caches de versões antigas.
self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// Cada pedido de arquivo: rede primeiro, cópia guardada se estiver offline.
self.addEventListener("fetch", (evento) => {
  if (evento.request.method !== "GET") return;
  if (new URL(evento.request.url).origin !== self.location.origin) return;
  // cache "no-cache": o GitHub Pages manda guardar cada arquivo por 10 min; assim o
  // navegador sempre pergunta ao site se mudou (se não mudou, a resposta é curtinha).
  evento.respondWith(
    fetch(evento.request.url, { cache: "no-cache" })
      .then((resposta) => {
        const copia = resposta.clone();
        caches.open(CACHE).then((c) => c.put(evento.request, copia));
        return resposta;
      })
      .catch(() => caches.match(evento.request, { ignoreSearch: true })),
  );
});
