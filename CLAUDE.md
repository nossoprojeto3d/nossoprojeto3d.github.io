# Site Nosso Projeto 3D

Site institucional e porta de entrada de vendas, publicado no GitHub Pages (repositório `nossoprojeto3d.github.io`): https://nossoprojeto3d.com.br/ (os endereços antigos `/site/...` levam pra raiz)
Todo push na `main` dispara `.github/workflows/deploy.yml`, que roda `astro check`, gera o site e publica. Se o check falhar, nada vai pro ar.

Feito em **Astro**, sem React nem Tailwind. É a **V4**: uma página só, **clara**, com o dourado da logo como destaque. A V3 (escura, com peças 3D em Three.js) está na etiqueta `v3-final`; a V2 em `backup-oficial-20261013`; a V1 em `v1-final`.

```bash
npm run dev        # http://localhost:4321/  (--host pra abrir no celular pela rede)
npm run build      # gera dist/ (lê os queridinhos do catálogo no ar; QUERIDINHOS_ARQUIVO=<caminho> usa um arquivo local)
npx astro check    # tipos e erros; rode antes de commitar
npm run testar     # bateria dos caminhos de contato (WhatsApp, Instagram, catálogo, Shopee); rode depois do build
npm run icones     # regenera favicon e ícones de app a partir de public/assets/logo.png
npm run fotos      # prepara as fotos da pasta ~/Desktop/Fotos do site
```

## Página

`src/pages/index.astro`, de cima pra baixo:

1. **Abertura com três portas**: "Nosso catálogo" (Para você; no celular, até 900px, abre o catálogo direto em nova aba e a seção "Sua ideia merece sair do papel" fica escondida; no computador desce até ela). **Celular (até 900px), "jeito de app"**: o h1 fica só para Google e leitor de tela e no lugar entra a boas-vindas `.app-ola` (foto do casal + "Oi! Somos o Júnior e a Thai"); depois "Nosso catálogo" maior (foto ocupando o cartão e botão "Abrir"), a fileira de queridinhos que arrasta pro lado (`[data-app-queridinhos]`, mesmo sorteio da vitrine) e os grupos em destaque (`.app-grupos`: Nossos Achadinhos grande, nas cores do app dele, porque é onde vem a comissão; Família menor). As portas "Sou maker" e "Quem somos" somem (Quem somos continua no fim da página); as ferramentas viram fileira que arrasta; embaixo fica a barra fixa `.abas-app` (Catálogo, Ferramentas, Cupom e, na ponta direita e em destaque, Achadinhos), e o body ganha espaço embaixo pra ela. No computador tudo isso fica escondido (`min-width:901px`), "Sou maker" (Para criadores) e "Quem somos". As três têm a mesma moldura; as duas primeiras são vitrines que trocam sozinhas a cada 3,2 s (queridinhos do catálogo e prints dos projetos), e a de Quem somos mostra só a foto do casal, fixa; no celular a vitrine fica na metade direita e o texto à esquerda. Cada porta desce até a seção dela.
2. **Sua ideia merece sair do papel** (`#comprar`), com dois públicos: **Para você** (`#para-voce`: 4 queridinhos sorteados no computador; no celular 2, que trocam sozinhos a cada 2,2 s passando por todos; catálogo e WhatsApp) e **Para empresas** (`#para-empresas`: texto de brindes, peças da categoria Brindes do catálogo + o card "Sua marca aqui", que fica sempre (no celular: 1 brinde + ele), link para `#categoria/Brindes` e WhatsApp de empresas).
3. **Para criadores** (`#criadores`): Calculadora, Fatiô (antes Ajuste 3MF), Dicas e STLs otimizados (cards claros no computador; lista com miniatura do lado no celular); cada card tem um desenho animado em CSS no lugar do print: `FerramentaAnimada.astro` (calculadora em roxo somando custos até o preço, ajuste em laranja com os controles deslizando, dicas em framboesa com cartões numerados passando) e `StlAnimado.astro` (arquivos baixando e uma impressora levantando a peça). Antes de abrir a pasta do Drive dos STLs, `AvisoStl.astro` (no layout) mostra o aviso de que os modelos são dos criadores do MakerWorld; ele pega qualquer link com `data-link="hub.stlsGratis"`. A vitrine da porta "Sou maker" continua com os prints de `public/assets/projetos/` e o `StlAnimado`.
4. **Nossas parcerias** (`#parcerias`): Voolt3D (link de afiliado com `rel="sponsored"`, cupom `CUPOM_VOOLT` com botão de copiar), Mercado Livre (só aparece quando `LINKS.hub.mercadoLivre` tiver o link) (o convite "Quero ser parceiro", no WhatsApp, fica no rodapé).
5. **Quem somos** (`#quem-somos`): foto, versículo, Goiânia, "Conheça nossa história" (diálogo `Historia.astro`) e Instagram.
6. **Grupos no WhatsApp** (links em `LINKS.grupos`; grupo com link vazio não aparece): no computador, a faixa `#grupos` (`.grupos-web`); no celular, os cartões `.app-grupos` e a aba Achadinhos. Não há mais botão flutuante.

- **Queridinhos e brindes**: o build do catálogo gera `catalogo/queridinhos.json` (MaisVendido preenchido, não esgotadas, com foto) e `catalogo/brindes.json` (categoria Brindes, não esgotadas, com foto). O build do site já põe as listas no HTML; no navegador o script busca a versão atual e sorteia. Mudou no painel do catálogo: a página acompanha sem precisar publicar o site. Para testar sem internet: `QUERIDINHOS_ARQUIVO=... BRINDES_ARQUIVO=... npm run build`.
- **Prints dos projetos**: `public/assets/projetos/*.jpg` (960×713, tema claro quando o projeto tem). Se um projeto mudar de cara, tire o print de novo.
- `empresas.astro`, `eventos.astro`, `para-voce.astro` levam para `#comprar`; os `#empresas` e `#eventos` antigos caem em "Para empresas" e `#voce` em "Para você".
- `404.astro`: o GitHub Pages serve esse arquivo em qualquer endereço inexistente do domínio; ele também leva `/calc-3d`, `/ajuste-3mf`, `/ajustes` e `/site` para os endereços novos (o Fatiô mudou de `/ajustes` para `/fatio` em 11/11/2026; `public/ajustes` e `public/ajuste-3mf` redirecionam na hora).

- **Natal** (`src/data/natal.ts` + `components/v4/Natal.astro`): faixa verde no topo com link para a categoria Natal do catálogo e neve caindo nela e atrás da abertura (`data-neve`). Some sozinho a partir de `NATAL_ATE` (o navegador confere a data, não precisa publicar). No próximo Natal, troque as datas e o texto em `natal.ts`. Para tirar antes da data: `git revert natal-2026` (etiqueta do commit que trouxe o tema; `antes-do-natal-2026` marca o site logo antes dele).

## Celular e computador são layouts diferentes

Desde 25/11/2026 a página tem duas caras, separadas em **900px** (`max-width:900px` = celular e tablet; `min-width:901px` = computador). Mudança pedida "só no celular" ou "só na web" fica do lado dela: não deixe vazar pro outro.

- **Computador**: a V4 original. Título que "imprime", três portas (Nosso catálogo, Sou maker, Quem somos) que descem até as seções, "Sua ideia merece sair do papel", Para criadores em cards, a faixa dos grupos (`.grupos-web`, `#grupos`, entre "Sua ideia" e Para criadores: faixa verde do Nossos Achadinhos com cupons empilhados e a Família numa linha branca embaixo), Parcerias e Quem somos.
- **Celular ("jeito de app")**: boas-vindas do casal no lugar do título (o h1 fica só pro Google), "Nosso catálogo" grande abrindo o catálogo direto, queridinhos em fileira, os grupos em destaque (Nossos Achadinhos grande, porque é onde vem a comissão; Família com cara de grupo do WhatsApp), ferramentas em fileira, Parcerias, Quem somos e a barra fixa `.abas-app` (Catálogo, Ferramentas, Cupom, Achadinhos na ponta direita). Some: a faixa `.grupos-web`, "Sua ideia merece sair do papel", as portas Sou maker e Quem somos e o efeito do título.
- Elementos só do celular: `.app-ola`, `.app-bloco` (queridinhos e grupos), `.porta-abrir`, `.abas-app`; escondidos no computador por um bloco `@media (min-width:901px)` no fim dos estilos de `index.astro`. A porta "Nosso catálogo" troca o destino por script (`data-celular`).
- A barra de abas tem fundo sólido `var(--bg)`: o Safari pinta a área da barra de endereço com a cor do que está fixo embaixo, e fundo translúcido deixava cores diferentes.
- Ao testar, confira as duas larguras (375px e 1440px).

## Onde mexer

- `src/data/links.ts`: **toda URL externa fica aqui**, no objeto `LINKS`. Use `href={LINKS.grupo.chave}` com `data-link="grupo.chave"` (o `medicao.js` usa pra saber de onde veio o clique). Links internos passam por `url("caminho/")`. Escreva `target="_blank" rel="noopener noreferrer"` em todo link externo.
- `MENSAGENS` em `src/data/links.ts`: a mensagem pronta de cada botão de WhatsApp, uma por parte do site (menu, menu do celular, Para você, Para empresas, rodapé), pra saber pela conversa de onde a pessoa veio. Use `whatsapp("origem")` no `href` e `data-link="whatsapp.origem"`. As mensagens têm que ser diferentes entre si (o `npm run testar` confere).
- `src/data/sites.ts`: os sites da casa (rodapé).
- `src/components/v4/`: `Topo` (cabeçalho; no celular só logo e WhatsApp), `Rodape`, `Historia`, `Redireciona`. `src/layouts/Pagina.astro`: cabeçalho HTML, SEO e o efeito `.surge`. `src/components/Icones.astro`: os ícones (`<use href="#i-nome"/>`).
- `src/styles/v4.css`: tokens de cor e tipografia, botões, seções.
- `public/achadinhos/`: o app **Nossos Achadinhos** (https://nossoprojeto3d.com.br/achadinhos/), que monta os posts do grupo de ofertas no WhatsApp. É uma página só (`index.html`), fora do Astro e com identidade própria (verde escuro e amarelo, logo NP oficial pintada no verde `#0E3A34` em `logo-np-verde.png` e nos ícones `icone-*.png`; no computador o novo post cabe numa tela, em três colunas: colar, ajustar, conferir e enviar); não aparece no site nem no sitemap (`noindex`). `config.js` guarda o endereço e a chave publicável do Supabase: é o mesmo projeto do Caixa (o plano gratuito só permite 2 projetos), mas em tabelas próprias com prefixo `achadinhos_` e com o mesmo login do Caixa: as duas contas de lá estão em `achadinhos_membros` e só elas leem e gravam (vazio = modo de teste, nada fica salvo). O nome de quem está no aparelho fica guardado no próprio aparelho. Tabelas, gatilho e como remover tudo: `supabase/schema.sql`.
- `achadinhos-ml/`: **gerador de meli.la** do Achadinhos, um Cloudflare Worker em https://achadinhos-ml.auto-insta.workers.dev (KV `DADOS`; publicar com `cd achadinhos-ml && npx wrangler deploy`, não vai sozinho no push; testes com `node --test achadinhos-ml/test`). Ao colar uma oferta, o app manda o link do outro grupo para `/api/converter`: o Worker abre o `meli.la`, que cai na vitrine social do afiliado (`/social/<nome>?matt_word&matt_tool&ref`), acha o produto em destaque (id no `affiliates_event`; título, foto, preço e endereço no cartão do produto, porque a página de produto pede verificação de robô), tira o rastreio e pede o link ao Gerador de links do ML (`POST /affiliate-program/api/v2/affiliates/linkbuilder/createLink`, corpo `{urls:[...], tag}`, com cookie e `x-csrf-token` da sessão). O Junior quer **só meli.la oficial** (a prévia com imagem no WhatsApp depende dele): nada de link curto próprio. A sessão vem de Ajustes > Mercado Livre, onde se cola o "Copy as cURL (bash)" do createLink (Chrome > Network); fica só no KV, nunca volta ao app, e os `set-cookie` do ML são juntados a ela a cada uso. Sessão vencida: o app avisa e manda reconectar. As rotas `/api` só atendem membros (confere `achadinhos_membros` com o token do Supabase de quem chama). Se a conversão falhar, o app volta ao jeito manual (abrir no ML e colar). O Worker também devolve do cartão do produto: preço antigo, desconto, frete, nota, vendidos e loja.
- **Menu do app**: Clonar oferta (abre a mensagem colada), Nova oferta (abre o "Do zero"), Template e Ajustes. Nova oferta e Clonar oferta são a mesma tela (view `novo`), no modo `S.manual`/`S.cZero`; a troca "Mensagem pronta | Do zero" dentro da tela não existe mais. **Sem aba de Histórico** (26/11/2026, o Junior não usava): os posts continuam salvos em `achadinhos_posts` e servem só para o aviso de produto repetido; `telaHistorico` ficou no código sem caminho até ela, caso volte.
- **Modelos das mensagens** (aba Template, troca Oferta | Cupom; editor à esquerda e prévia fixa à direita no computador, prévia embaixo no celular): texto com campos; linha com campo vazio some e trecho entre `[ ]` só aparece se o campo dele tiver valor. Oferta: `{titulo} {preco} {cupom} {cupons} {desconto} {de} {frete} {avaliacao} {loja} {frase} {absurda} {link}`. Cupom: `{abertura} {aviso} {cupons} {codigos} {chamada} {link}`. Botão Emoji com uma lista fixa (`EMOJIS`). A imagem do post de cupom (enviar, copiar prompt, voltar à padrão; guardada no aparelho em `na-img`) fica na troca Cupom da aba Template, não em Ajustes. Ficam no KV do Worker (`/api/modelo`, chaves `modelo-oferta` e `modelo-cupom`, valem para os dois) com cópia no aparelho (`na-modelo-oferta`, `na-modelo-cupom`); vazio = `MODELO_PADRAO`, que repete o formato antigo.
- `public/folego/`: o **Fôlego** (https://nossoprojeto3d.com.br/folego/), app de finanças pessoais do Junior. Uma página só (`index.html`, HTML/CSS/JS puro), fora do Astro, `noindex` e fora do sitemap; dá para pôr na Tela de Início do iPhone (`manifest.webmanifest`, `icone-*.png`). Os dados ficam no aparelho (`localStorage`, chave `folego.estado.v1`) e, se ligado em Ajustes > Nuvem, num repositório **privado** do GitHub (padrão `nossoprojeto3d/folego-dados`) pela API de conteúdo, com token fine-grained salvo só no aparelho: `folego.json` (fonte) e `folego.csv` (planilha só para leitura, separada por `;`). Sem Supabase de propósito (plano gratuito no limite). Vence o arquivo com `atualizadoEm` mais novo; ao voltar para o app ele confere a nuvem.
- `public/`: vai pro ar como está. `assets/medicao.js` é o Google Analytics compartilhado com os outros projetos: se mudar aqui, avisar que precisa copiar pros outros. `googlee4343bf2118f52f0.html` é a verificação do Google Search Console (não apagar nem renomear). `sitemap.xml`: atualizar o `lastmod` quando o conteúdo mudar.
- `public/assets/og/og-image.html`: fonte da prévia que aparece no WhatsApp. Depois de editar, gere de novo o `og-image.jpg` em 1200×630 e aumente o `?v=` em `Pagina.astro` (o WhatsApp guarda a prévia antiga).

## Identidade visual

Fundo creme (`--bg` #faf8f2), superfícies brancas, texto quase preto e o **dourado da logo** como destaque (`--ouro-grad` nos botões e setas, `--ouro-texto` #8A6A0A nos rótulos, que dá para ler no claro). Títulos em **Archivo** (largura 112%, peso 750 a 800) e texto em **Instrument Sans**. Verde só no WhatsApp. Sem tema escuro. Use as variáveis de `v4.css` em vez de cores soltas.

## Cuidados

- Estilos de elementos que o script cria (peças sorteadas, quadros da vitrine) usam `:global(...)` dentro do seletor da seção: o Astro não marca o HTML criado pelo JS.
- Imagens com `width`/`height` no HTML e `aspect-ratio` no CSS precisam de `height:auto`, senão a altura do atributo vence.
- As vitrines só giram com a porta na tela, com a aba aberta e sem "reduzir movimento".
- `.surge` nunca esconde o bloco (só desliza ao aparecer): conteúdo invisível esperando o JS já deu tela vazia em teste.
- Safari do iPhone: não tem `animation-timeline`. Efeitos importantes usam `IntersectionObserver`.
- O compactador do build (esbuild) mantém só a última de propriedades duplicadas: em `backdrop-filter`, escreva `-webkit-backdrop-filter` primeiro.

## Imagens

- Fotos: 4:5, 1080×1350, JPEG sRGB, no máximo ~250 KB, em `public/assets/fotos/<número>-<nome>.jpg`. Hoje só a `01-casal.jpg` aparece (Quem somos).
- As originais chegam em `~/Desktop/Fotos do site/`, nomeadas só com o número. `npm run fotos` enquadra, comprime e grava com o nome certo. Não use o `/otimizar-imagens` aqui: ele faz commit sozinho.

Abertura: no computador (no celular, até 900px, ele já aparece pronto), o título "imprime" ao carregar (classes `.impresso` e `.bico` no h1 de `index.astro`, só CSS, roda uma vez; com "reduzir movimento" aparece inteiro).

Ritmo (computador ≥1101px): Para você e Para empresas em zigue-zague (texto de um lado, peças do outro); Ferramentas numa faixa `.faixa` com título e subtítulo lado a lado (`.secao-topo`); Parcerias centralizada (`.topo-centro`); foto de Quem somos maior, encostada na borda esquerda (≥901px). Peças: `.peca-foto` com zoom e "Ver peça" (setinha no celular). Cupom da Voolt em formato de ticket (classe `copiado` ao copiar).

## Roteiro de teste

Usado pelo `/conferir-site`, no build (`npm run build` e `npx astro preview`), no celular (375px), tablet (768px) e desktop:

1. `npm run testar` sem falhas (links, mensagens prontas do WhatsApp, redirecionamentos, queridinhos e destinos no ar).
2. A página e a 404 abrem sem erros no console.
3. As três portas descem até as seções (no celular, "Nosso catálogo" abre o catálogo); as vitrines de "Nosso catálogo" e "Sou maker" trocam sozinhas.
4. "Para você" mostra 6 queridinhos (4 no celular) com foto quadrada, nome e preço; recarregar muda o sorteio; cada um abre a peça no catálogo.
5. Todo botão de contato (cabeçalho, Para você, Para empresas, rodapé) fica visível, sem nada por cima, e abre em nova aba. Não envie mensagem no WhatsApp.
6. `/empresas/`, `/eventos/`, `/para-voce/` e `/#voce` caem em "Para você"; os antigos `/site/...`, `/calc-3d`, `/ajuste-3mf` e `/ajustes` levam para os endereços novos.
7. "Conheça nossa história" abre e fecha o diálogo.
8. Sem rolagem horizontal em 320px, 375px e 768px.

## Bot do WhatsApp do Nossos Achadinhos (app de computador)

O botão de envio do Achadinhos dispara sozinho nos grupos pelo **chip provisório** (já comprado e dentro dos grupos). **Sem servidor e sem nuvem com cartão** (Oracle pediu CNPJ; Google Cloud testado e apagado em 26/11/2026). **Isso muda na semana de 8/12/2026**: o robô vai para um servidor pago 24 h (ver "Próxima evolução" no fim). O WhatsApp roda no computador como aparelho conectado do chip (até 4 por número). Pasta `achadinhos-robo/` (Evolution + Docker) e a ponte `achadinhos-ml/src/robo.js` ficaram só como referência.

**Como funciona (27/11/2026)**
- `achadinhos-robo-local/`: `nucleo.mjs` (ações `status`, `qr`, `grupos`, `enviar` só para `…@g.us`, até 10 mensagens, 1 a 3 s entre elas, `desconectar`; erros em português), `whatsapp.mjs` (Baileys 7.0.0, identidade `Browsers.macOS('Chrome')`: em 1/12/2026 o WhatsApp passou a fechar a conexão antes do QR com `'Desktop'` (erro 428) e a recusar o rc14 (405), o que aparecia como "o WhatsApp não mandou o QR Code"; prévia do link montada à mão, seguindo o redirecionamento do meli.la e convertendo o og:image com sharp, porque o Baileys não segue para outro domínio), testes em `test/` (`npm test`).
- **App de Mac pronto e em uso** (Electron 45.3.0, `app/main.mjs`): abre https://nossoprojeto3d.com.br/achadinhos/ numa janela; `app/preload.cjs` expõe `window.ACHADINHOS_APP.robo(corpo)` por IPC (sem porta; o main confere que a página é do site). Como carrega o site, **visual e textos mudam só publicando o site**; novo build só quando mudar `app/`, `nucleo.mjs` ou `whatsapp.mjs`. O Mac não dorme durante envio, fechar no meio pede confirmação, sem internet mostra `app/offline.html`, links de fora abrem no navegador. Sessão do chip em `~/Library/Application Support/Nossos Achadinhos/sessao`.
- Gerar o Mac: `npm run mac` → `dist/Nossos-Achadinhos-Mac.dmg` (o app pronto fica em `dist/mac-arm64/`) (ad-hoc, `hardenedRuntime: false`, senão o sharp não carrega). Teste contra o localhost: `npm run app:teste`. O npm novo bloqueia os scripts de instalação: depois do `npm install`, rodar `node node_modules/electron/install.js`.
- Na página (`index.html`): `ROBO_LOCAL` liga o bot só com `CFG.robo === 'local'` **e** dentro do app (ou no localhost); `chamaRobo` usa o IPC do app e, no localhost, `http://127.0.0.1:3737/robo` (o bot de Terminal, `npm start`). No navegador comum o envio é sempre "Enviar pelo meu WhatsApp".
- Envio: popup com barra; fecha sozinho com aviso quando todos recebem; com falha, fica aberto com Reenviar/Fechar. Grupos escolhidos valem para os dois computadores: ficam no Supabase (`achadinhos_ajustes`, chave `grupos`, lista de jids; só membros leem/gravam) com cópia no aparelho (`na-robo-sel`); o site recarrega ao entrar, ao voltar para a janela e antes de cada envio. Se o banco ainda não tem a chave, sobe a escolha local.

**Situação em 27/11/2026**
- Mac testado pelo Junior em 27/11/2026: QR lido e envio para grupo funcionando.
- O bot do Terminal foi aposentado em 27/11/2026: aparelho antigo removido do chip e a pasta `achadinhos-robo-local/sessao` apagada.

**Falta, em ordem**
1. Junior: conectar o chip no app e testar (oferta com e sem cupom, cupom com imagem, prévia do meli.la, parar no meio, chip fora do grupo).
2. **Windows da Thai:** instalador pronto (27/11/2026), gerado no GitHub Actions (`.github/workflows/achadinhos-windows.yml`, runner Windows, roda sozinho quando muda `app/`, `build/`, `nucleo.mjs`, `whatsapp.mjs` ou package*) e publicado no link fixo https://github.com/nossoprojeto3d/nossoprojeto3d.github.io/releases/download/achadinhos-windows/Nossos-Achadinhos-Setup.exe (release `achadinhos-windows`, substituído a cada build). Sem assinatura: o Windows avisa na 1ª vez ("Mais informações › Executar assim mesmo"). Falta a Thai instalar e ler o QR do mesmo chip. O mesmo workflow gera o `.dmg` do Mac (Apple Silicon) em `.../releases/download/achadinhos-windows/Nossos-Achadinhos-Mac.dmg`. **Sempre que uma mudança exigir app novo, avisar o Junior e mandar os dois links.** No Windows a barra de menus fica escondida (`autoHideMenuBar`). Testes com `node --test "test/*.test.mjs"` (o Node 22 não aceita pasta).
3. Talvez: abrir junto com o computador (o Junior não quis por enquanto, 27/11/2026).

**Cuidados contra banimento:** espera de 10 s ou mais entre grupos, nada de mensagem no privado em massa, não adicionar pessoas aos grupos, não entrar em muitos grupos de uma vez. Se o chip for banido, o grupo continua: o número do Nosso Projeto 3D fica como dono/admin e um chip novo entra no lugar.

## Próxima evolução: Espelhar grupos + servidor 24 h (planejado em 1/12/2026, implementar na semana de 8/12/2026)

Objetivo: substituir a EVOLT (evoltflow.com.br, plano pago; o Junior só usa o "Espelhar grupo"). O plano da EVOLT acaba por volta de **22/12/2026**: o nosso precisa estar no ar e testado antes disso. Nada foi construído ainda.

**Como a EVOLT faz (analisado em 1/12/2026, só leitura, na conta do Junior)**
- O chip conectado lá é **o mesmo chip provisório** do bot do Achadinhos (WhatsApp Web não oficial, aparelho conectado; ids `@c.us`, então whatsapp-web.js/WPPConnect ou parecido). Ele já está dentro dos grupos de origem.
- Fila 1 de hoje: copia de 3 grupos de ofertas 3D, manda para o NOSSOS ACHADINHOS ✨; só Mercado Livre; 1 oferta a cada 15 min; 08:00–02:00; todo dia; com imagem; tempo máximo na fila 2 h (a que espera mais é descartada); 18 palavras bloqueadas; modo "Montar com meu texto".
- Para cada mensagem do grupo de origem: acha o link do ML (normalmente meli.la de outro afiliado), descobre o produto, gera o meli.la **do Junior** (lá guardam a sessão do ML e o `matt_word`), aplica loja/preço mín-máx/blacklist/repetidos, monta o texto com o modelo (`#titulo# #preco# #precode# #desconto# #cupom# #link#`…, com preço atual da loja e cupom automático) e põe na fila com intervalo e horário.
- Lista de cupons: quando a origem posta uma lista, sai na hora (fora da fila de horários), trocando o link de "ative aqui" pelo do Junior, tirando @, telefone e links de grupo, códigos como vieram; a mesma lista não sai 2 vezes em 12 h; imagem opcional por cima.
- Opções da EVOLT que **não** vamos copiar: modo "Copiar o texto do grupo de origem", Shopee/Amazon/Magalu/Shein, várias filas (por enquanto).

**Decisões do Junior (1/12/2026)**
- Texto sempre com o **nosso Template** (aba Template, `{titulo} {preco} {cupom} {link}`…); sem modo copiar.
- **Lista de cupons entra na primeira versão** ("é muito importante"), usando o modelo de Cupom.
- **Regras próprias e editáveis**, definidas com ele na hora de implementar. Já pedidas: bloquear por palavras (como hoje) e **só mandar quando contém uma palavra escolhida**; outras a definir (preço mín/máx, horário, dias, intervalo, tempo máximo na fila, não repetir produto em 12 h são as candidatas óbvias).
- **Não rodar no Mac.** Vai para um **servidor pago ligado 24 h** que precisa aguentar o **Achadinhos e o Bambuzal** juntos. Opções levantadas (preços de blogs/comparadores, conferir no site oficial): Hostinger VPS KVM 1 São Paulo (1 vCPU, 4 GB, ~R$ 28–30/mês na promoção de contrato longo, renovação ~R$ 48–60, cobra o período na compra), Hetzner CX22 (~€4–4,50/mês, cartão internacional, plano saindo de linha), Magalu Cloud (~R$ 30, sem preço oficial confirmado). Recomendação: Hostinger KVM 1. O Junior contrata e paga; o acesso ao servidor ele cola onde for indicado (nunca no chat).

**Plano de implementação**
1. **Robô no servidor**: o Baileys de `achadinhos-robo-local/` (`nucleo.mjs`, `whatsapp.mjs`) vira um serviço no VPS que reinicia sozinho e é o único dono da sessão do chip (QR lido uma vez pela tela do Achadinhos). Os apps de Mac/Windows e o site passam a chamar esse robô (com o mesmo controle de membros do Supabase) em vez de abrir sessão própria: assim o envio funciona até do celular. Duas sessões no mesmo aparelho conectado brigam.
2. **Escuta**: `messages.upsert` só dos grupos de origem escolhidos, ignorando o que nós mesmos mandamos; pega texto, imagem e links (meli.la, mercadolivre.com.br, produto.mercadolivre).
3. **Montar a oferta**: link → Worker `achadinhos-ml` `/api/converter` (já devolve produto, preço, de, desconto, foto, frete e o nosso meli.la) → código de cupom achado no texto → modelo de Oferta do KV.
4. **Regras** (as definidas com o Junior) + **reconhecer lista de cupons** e mandar na hora com o modelo de Cupom.
5. **Fila persistente** no servidor (sobrevive a reinício), envio com intervalo e espera entre grupos (cuidados contra banimento acima), registro de enviado/bloqueado com o motivo.
6. **Tela "Espelhar" no app Achadinhos**: origens e destinos (da lista de grupos do chip), regras, liga/desliga, "Envios de hoje" e fila. Layout: mostrar 3 opções antes.
7. **Teste**: 1–2 dias em modo simulação (escuta e mostra o que mandaria, sem enviar) lado a lado com a EVOLT; depois desligar a fila da EVOLT e ligar a nossa. As duas ligadas = tudo duplicado.

**Pontos em aberto para a semana do upgrade**
- **Bambuzal no servidor**: ele fala com as A1 por MQTT na rede de casa (192.168.1.x) e com a câmera Yoosee por RTSP/UDP. Um VPS não enxerga essa rede: precisa de um aparelho em casa no Tailscale como "subnet router" (Android velho, Raspberry Pi ou roteador com Tailscale) ou ler pela nuvem da Bambu (não oficial, risco). Decidir com o Junior; detalhes no CLAUDE.md do `gestao-impressoras-3d`.
- Sessão do ML vence: a oferta fica parada na fila e o app avisa para reconectar (já existe o aviso).
- Risco de banimento é o mesmo da EVOLT; manter intervalo de 15 min.
