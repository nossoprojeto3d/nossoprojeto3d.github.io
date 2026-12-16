# Loja de arquivos 3D (Malha) — escopo (fechado com o Junior em 12/12/2026)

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
| O que recebe | Um 3MF (cores pintadas e configurações) ou um ZIP com vários 3MF; STL não é aceito (decidido em 13/12/2026) |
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

- **Logo:** conceito "M de malha" aprovado em 13/12/2026; arquivos em `~/Claude/logos-criadas/malha/` (README lá).

## Testes dos riscos (13/12/2026)

1. **Licença dentro do ZIP no Worker gratuito: passou.** `malha/worker/src/zip.mjs` lê só o fim do ZIP (Range), passa o começo direto e emenda a licença sem compressão + o diretório central novo. Num Worker de teste, um ZIP de 10,7 MB saiu íntegro (`unzip -t` e o Utilitário de Arquivo do Mac) gastando 3 a 5 ms de CPU (o limite gratuito é 10 ms). Testes: `cd malha/worker && node --test test/`. Não aceita ZIP64 (acima de 4 GB).
2. **Drive: passou no teste.** Projeto `malha-loja` no Google Cloud, conta de serviço `malha-downloads@malha-loja.iam.gserviceaccount.com` (só leitura), pasta "Malha (arquivos da loja)" no Drive da NP3D compartilhada com ela. Chave em `~/.config/malha/conta-servico.json` (fora do repositório; vira segredo do Worker). `malha/worker/src/drive.mjs` assina o token com WebCrypto e lê por Range: 150 downloads seguidos do mesmo ZIP de 3,3 MB, zero erros. O Google não publica o limite por arquivo (há relatos de `downloadQuotaExceeded`), então o ZIP fica também no cache do Cloudflare e o painel mostra os erros do Drive.
3. **Taxa do Pix na conta CPF: 0,99%, na hora** (Taxas e parcelas › Checkout, conta do Junior, 13/12/2026). Numa venda de R$ 19,90 ficam R$ 0,20. Aplicação "Malha loja de STL" criada no Mercado Pago Developers (Checkout Transparente, API de Orders, id 1233216252618343). Credenciais de teste em `~/.config/malha/mp-teste.token`; um Pix de teste de R$ 19,90 (`POST /v1/orders`, `payment_method {id:'pix', type:'bank_transfer'}`, `expiration_time PT15M`) voltou com QR (copia e cola + imagem base64) e status `action_required/waiting_transfer`.

**Segredos** (nunca no repositório): `~/.config/malha/` com `conta-servico.json`, `brevo.key`, `mp-teste.token`; viram segredos do Worker com `wrangler secret put`.
4. **Brevo: passou.** Conta gratuita (300 e-mails/dia) na conta Google da NP3D; domínio de envio `malha.nossoprojeto3d.com.br` autenticado (código Brevo, 2 DKIM e DMARC no DNS do Cloudflare). A raiz do domínio continua sem e-mail (SPF `-all`, MX nulo, DMARC reject). Remetente `arquivos@malha.nossoprojeto3d.com.br`. Chave de API `malha-worker` (e-mails transacionais + leitura da conta, vence em 13/12/2027 ou após 90 dias sem uso) em `~/.config/malha/brevo.key`. E-mail de teste com código caiu na caixa de entrada do Gmail (aba Atualizações).

- **Ajuda no pagamento** (pedido do Junior, 13/12/2026): a tela do Pix (e a de pagamento recebido) tem o contato direto dele, "Problema com o pagamento? Fale com a gente no WhatsApp", com mensagem pronta citando o modelo e o número do pedido.

## Construção (13/12/2026)

Worker, página, painel e aviso no WhatsApp prontos e testados (detalhes no CLAUDE.md, seção Loja Malha). Diferença do plano: os dados ficam no **D1 da Cloudflare**, não no Supabase (plano grátis no limite); o painel continua com o login do Supabase. Teste de ponta a ponta no Worker local com Mercado Pago falso: entrar com código (e-mail real), Pix, liberação, e-mail de pagamento recebido, aviso, 5 downloads, ZIP com LICENCA.txt íntegro (unzip e Utilitário de Arquivo), link de uso único. Credenciais de produção do Mercado Pago ativas desde 13/12/2026 (setor Arte / artesanato); Pix de R$ 1,00 criado e cancelado para conferir.

Mercado Pago de produção ativo desde 13/12/2026 (setor Arte / artesanato); um Pix real de R$ 1,00 foi criado e cancelado para conferir. Token só em `~/.config/malha/mp-producao.token` e no segredo `MP_TOKEN`.
