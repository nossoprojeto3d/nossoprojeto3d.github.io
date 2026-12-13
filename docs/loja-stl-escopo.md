# Loja de STL — escopo (fechado com o Junior em 12/12/2026)

Endereço: https://nossoprojeto3d.com.br/stl/ — app próprio (como Achadinhos/Fôlego), cara da marca (creme e dourado).
Objetivo: transformar os 10k seguidores em renda vendendo arquivos (até ~R$ 30) e comissão das cores usadas.
Custo: zero, ou o mínimo possível. Próximos passos: layout → construção.

## Decisões
| Tema | Decisão |
| --- | --- |
| Grátis | Os STLs grátis continuam grátis na vitrine; os novos/melhores são pagos |
| Pagamento | Só Pix, automático pelo Mercado Pago (QR na hora, libera o download sozinho). Confirmar a taxa antes de construir |
| Conta | Login por código no e-mail (sem senha) + página "Meus arquivos" |
| Grátis pede login? | Sim (vira lista de contatos para lançamentos/cupons) |
| Proteção | Arquivos trancados, download só logado, link que vence em minutos, até 5 downloads por compra, licença com nome/e-mail do comprador dentro do ZIP |
| O que recebe | ZIP com STL + 3MF (cores pintadas e configurações) + PDF curto com cores e dicas |
| Cores | Cada modelo lista os filamentos (bolinha, nome, marca, gramas) com botão de afiliado (Voolt ou ML); vale nos grátis também |
| Licença | Pessoal no preço normal; licença comercial (vender as impressas) vendida à parte, mais cara (ex.: 3x) |
| Cadastro | Painel /stl/painel no celular e no computador: fotos, nome, preço/grátis, ZIP, cores com link |
| Painel: quem entra | Junior e Thai (contas de `achadinhos_membros`) |
| Encomenda | Só botão "Quero um arquivo exclusivo" abrindo o WhatsApp com mensagem pronta |
| Documento | Começa no CPF; abrir MEI quando vender com frequência |
| Reembolso | Até 7 dias e só antes do primeiro download; depois, só com defeito. Escrito nos termos e na tela de compra |
| Arquivos | Google Drive privado (sem risco de cobrança), entregue pelo Worker. **Painel de saúde dos downloads**: erros, falhas, lentidão, uso |
| E-mail | Brevo (300/dia grátis, contato@nossoprojeto3d.com.br; DNS no domínio). **Painel com uso do dia, perto do limite e alerta** |
| Aviso de venda | WhatsApp pelo robô do Mac, no particular do Junior e da Thai; também avisa erro de download e e-mail perto do limite |
| Lançamento | 5 a 15 arquivos: vitrine simples, sem busca nem categorias |

## Peças previstas (reaproveitando o que existe)
- Página estática em `public/stl/` (GitHub Pages).
- Supabase atual (projeto do Caixa/Achadinhos, tabelas `stl_*`): login, produtos, compras, downloads, registro de saúde.
- Cloudflare Worker (como o `achadinhos-ml`): cria o Pix no Mercado Pago, recebe o aviso de pagamento, gera o link curto de download, busca o ZIP no Drive (conta de serviço) e junta a licença do comprador.
- Robô do Mac: avisos no WhatsApp.

## Riscos para testar primeiro
1. Juntar a licença ao ZIP dentro do Worker grátis (limite de CPU): acrescentar o arquivo ao ZIP sem recomprimir, passando o resto direto.
2. Google Drive via Worker: limite de downloads do Google em arquivo muito baixado; o painel de saúde mostra isso.
3. Taxa real do Pix no Mercado Pago no CPF e prazo para o dinheiro cair.
4. Brevo: verificação do domínio e cair na caixa de entrada (não no spam).

## Visual (escolhido em 13/12/2026)
- **Nome:** Malha, com "por Nosso Projeto 3D" pequeno ao lado.
- **Layout:** estilo app (saudação/título, lançamento da semana em destaque, fileiras/grade de modelos, barra de abas no celular: Loja, Grátis, Meus arquivos, Exclusivo).
- **Identidade:** referência Linear (DESIGN.md em `~/.claude/design-md-repo/design-md/linear.app/`): fundo #010102, superfícies #0f1011/#141516, bordas 1px #23252a, texto #f7f8f8 / #8a8f98, um acento lilás #5e6ad2 (hover #828fff) só em botão de compra e destaque; Inter 600 com letras apertadas; título em degradê branco→cinza; brilho lilás suave no topo.
- **Página do modelo:** foto, ficha em 3 colunas (tempo, filamento, arquivos), "Cores que usamos" com Comprar (afiliado), barra fixa com preço e "Comprar com Pix".
- Rascunho: opção 7 (`malha.png`). Fotos dos modelos de preferência com fundo neutro/escuro.
- Falta desenhar: compra com QR do Pix, login por e-mail, Meus arquivos, painel (vendas + saúde do Drive e do Brevo). Falta o logo.

- **Logo:** conceito "M de malha" aprovado em 13/12/2026; arquivos em `~/Claude/malha-logo/` (README lá).

## Testes dos riscos (13/12/2026)

1. **Licença dentro do ZIP no Worker gratuito: passou.** `malha/worker/src/zip.mjs` lê só o fim do ZIP (Range), passa o começo direto e emenda a licença sem compressão + o diretório central novo. Num Worker de teste, um ZIP de 10,7 MB saiu íntegro (`unzip -t` e o Utilitário de Arquivo do Mac) gastando 3 a 5 ms de CPU (o limite gratuito é 10 ms). Testes: `cd malha/worker && node --test test/`. Não aceita ZIP64 (acima de 4 GB).
2. **Drive: risco confirmado, sem número oficial.** O Google não publica o limite de download por arquivo, e há relatos de `downloadQuotaExceeded` com conta de serviço. Defesa planejada: guardar o ZIP no cache do Cloudflare (Cache API, grátis) para o Drive ser lido poucas vezes, e o painel mostrar erros do Drive. Falta o teste real com a conta de serviço.
3. **Taxa do Pix na conta CPF:** o Mercado Pago anuncia 0,99% no checkout, mas as fontes divergem; o valor real só aparece na conta dele.
4. **Brevo:** falta criar a conta e autenticar o domínio (SPF/DKIM) para testar a chegada na caixa de entrada.
