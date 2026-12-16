# dindin

App de finanças pessoais para o celular. Ao abrir, ele mostra o dia e **quanto você pode gastar hoje**.

```
para cada dia D até a véspera do 3º pagamento:
  (saldo + tudo que entra − tudo que sai até D) ÷ dias de hoje até D
pode gastar por dia = o MENOR desses valores (o "dia mais apertado")
```
Assim o app não deixa gastar hoje o dinheiro que vai faltar depois do próximo pagamento.

- Instalável no celular como app (PWA), abre até sem internet.
- **Os dados ficam só no seu aparelho.** Este repositório guarda apenas o código, nenhum valor de ninguém.
- Pagamentos configuráveis: dia fixo, último dia do mês, N-ésimo dia útil, semanal ou a cada 2 semanas, com feriados nacionais, antecipar/adiar e troca de emprego.

## Rodar no computador

```powershell
node --test                 # roda os testes
python -m http.server 8000  # abre em http://localhost:8000
```

## Estrutura

| Arquivo | O que faz |
|---|---|
| `index.html` | a página (as telas são desenhadas dentro de `<main id="app">`) |
| `css/estilo.css` | o visual |
| `js/app.js` | o "porteiro": escolhe a tela e cuida da barra de abas (Hoje, Pagar, +, Gastos, Futuro; Ajustes fica no topo da tela Hoje) |
| `js/inicio.js` | tela principal: "você pode gastar hoje", saldo, contas do período, reserva |
| `js/configuracao.js` | configuração inicial (passo a passo) e Ajustes (menu por assunto, um assunto por vez), backup |
| `js/secoes.js` | as partes do formulário (pagamentos, saldo, cartões, contas, metas, categorias) |
| `js/datas.js` | calendário: dias úteis, feriados, regras de pagamento |
| `js/calculo.js` | versão antiga da conta do "pode gastar" (hoje só os testes usam; a conta de verdade está em `projecao.js`) |
| `js/compromissos.js` | versão antiga da lista de compromissos (a tela só usa `entradasAReceber` daqui) |
| `js/acoes.js` | marcar como pago, receber pagamento, ajustar saldo |
| `js/lancar.js` | tela "Gastei / Entrou" (valor, categoria, débito ou crédito, parcelas) |
| `js/gastos.js` | gastos do mês: resumo do mês/ano, por categoria com limite e comparação com o mês anterior, busca, lista (tocar edita, × apaga) |
| `js/pagar.js` | a pergunta "paguei" (valor pago e se tira do saldo), usada na aba Pagar e no aviso da tela Hoje |
| `js/contas.js` | aba Contas: contas e faturas separadas pelo pagamento que paga cada uma, marcar como pago |
| `js/faturas.js` | aba Faturas: faturas mês a mês pelo vencimento, compras e parcelas, "paguei", parcela de antes do app |
| `js/futuro.js` | aba Futuro: o extrato do futuro mês a mês até dezembro do ano que vem (como a planilha) |
| `js/grafico.js` | o gráfico do saldo mês a mês (SVG) da aba Futuro |
| `js/resumo.js` | resumo do mês e do ano: entrou, gastou, guardou, economia % |
| `js/icones.js` | os ícones de linha (SVG) usados no lugar de emojis |
| `js/assinaturas.js` | assinaturas no cartão: viram gasto sozinhas no dia da cobrança e já contam nas faturas futuras |
| `js/sugestao.js` | o app aprende com o que você lança: categoria automática pela descrição, autocompletar e avisos de limite |
| `js/trava.js` | bloqueio com Face ID (chave de acesso do próprio iPhone, sem servidor) |
| `js/compartilhar.js` | o resumo do mês vira uma imagem para compartilhar |
| `js/devem.js` | "me devem": gasto dividido ou pago por alguém; quando a pessoa paga, vira entrada |
| `js/extrato.js` | conferir com o extrato do banco (OFX ou CSV): mostra o que falta lançar |
| `js/movimento.js` | o que faz o app reagir: números que contam até o valor novo, barras que enchem e o "ir para" que abre outra tela já no lugar certo |
| `js/calendario.js` | gera o arquivo de lembretes (.ics) com os vencimentos para o calendário do celular |
| `js/rapido.js` | atalhos de gasto rápido (os gastos que mais se repetem) |
| `js/projecao.js` | a conta da projeção dia a dia e a lista de faturas (funções puras, com testes) |
| `js/lancamentos.js` | o que cada lançamento faz no saldo e nas faturas (e como desfazer) |
| `js/cartoes.js` | em qual fatura cai a compra (fechamento/vencimento) e as parcelas |
| `js/dinheiro.js` | "1.234,56" ↔ centavos ↔ "R$" |
| `js/armazenamento.js` | guarda tudo no aparelho (localStorage), backup |
| `testes/` | testes automáticos (`node --test`) |
