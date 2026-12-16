# dindin

App de finanças pessoais para o celular. Ao abrir, ele mostra o dia e **quanto você pode gastar hoje**.

```
pode gastar hoje = (saldo − contas que ainda vencem − guardar/investir) ÷ dias até o próximo pagamento
```

- Roda no navegador e pode ser instalado no celular (PWA).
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
| `js/app.js` | o "porteiro": escolhe a tela (configuração inicial, início ou configurações) |
| `js/inicio.js` | tela principal: "você pode gastar hoje", saldo, contas do período, reserva |
| `js/configuracao.js` | configuração inicial (passo a passo) e tela Configurações, backup |
| `js/secoes.js` | as partes do formulário (pagamentos, saldo, cartões, contas, metas, categorias) |
| `js/datas.js` | calendário: dias úteis, feriados, regras de pagamento |
| `js/calculo.js` | a conta do "pode gastar hoje" |
| `js/compromissos.js` | o que ainda sai antes do próximo pagamento (contas, faturas, metas) |
| `js/acoes.js` | marcar como pago, receber pagamento, ajustar saldo |
| `js/dinheiro.js` | "1.234,56" ↔ centavos ↔ "R$" |
| `js/armazenamento.js` | guarda tudo no aparelho (localStorage), backup |
| `testes/` | testes automáticos (`node --test`) |
