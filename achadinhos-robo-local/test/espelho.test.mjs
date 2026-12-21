import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import * as R from '../espelho/regras.mjs';
import { carregaPagina } from '../espelho/pagina.mjs';
import { classifica, montaOferta, montaCupom, viraCupom, cupomSemCodigo } from '../espelho/montagem.mjs';
import { comMarca } from '../espelho/marca.mjs';
import sharp from 'sharp';

const P = carregaPagina(fileURLToPath(new URL('../../public/achadinhos/index.html', import.meta.url)));
/* 5/12/2026 é sábado; horários em Brasília (UTC-3) */
const em = (dia, hhmm) => Date.parse(`2026-12-${String(dia).padStart(2, '0')}T${hhmm}:00-03:00`);

test('palavra ignora maiúscula, minúscula e acento', () => {
  assert.equal(R.achaPalavra('Super PROMOÇÃO de bico', ['promocao']), 'promocao');
  assert.equal(R.achaPalavra('super promocao', ['Promoção']), 'Promoção');
  assert.equal(R.achaPalavra('Fone JBL', 'mouse, fone'), 'fone');
});

test('palavra só vale inteira', () => {
  assert.equal(R.achaPalavra('Suporte de telefone', ['fone']), '');
  assert.equal(R.achaPalavra('Kit X-full 3D', ['X-full']), 'X-full');
  assert.equal(R.achaPalavra('Filamento Sol3d', ['sol3d']), 'sol3d');
});

test('tipo bloqueio: passa tudo menos as bloqueadas', () => {
  const f = { tipo: 'bloqueio', bloqueadas: ['Creality'] };
  assert.equal(R.passaPalavras(f, 'Bico Bambu').ok, true);
  assert.deepEqual(R.passaPalavras(f, 'Mesa CREALITY'), { ok: false, motivo: 'palavra bloqueada "Creality"' });
});

test('tipo palavra-chave: só passa com a palavra, e as bloqueadas não valem', () => {
  const f = { tipo: 'chave', chaves: ['Bambu'], bloqueadas: ['usado'] };
  assert.equal(R.passaPalavras(f, 'Bico BAMBU lab').ok, true);
  assert.equal(R.passaPalavras(f, 'Bico genérico').motivo, 'sem a palavra-chave');
  assert.equal(R.passaPalavras(f, 'Bambu usado').ok, true);
  assert.equal(R.passaPalavras({ tipo: 'chave', chaves: [] }, 'Bambu').motivo, 'sem palavra-chave escolhida');
});

test('preço mínimo e máximo', () => {
  assert.equal(R.numeroDoPreco('R$ 1.234,56 no Pix'), 1234.56);
  assert.equal(R.passaPreco({ precoMin: 20 }, 'R$ 19,90').ok, false);
  assert.equal(R.passaPreco({ precoMax: 100 }, 'R$ 99,90').ok, true);
  assert.equal(R.passaPreco({ precoMin: 20 }, '').ok, true);
});

test('horário que passa da meia-noite conta a madrugada no dia anterior', () => {
  const f = { inicio: '08:00', fim: '02:00', dias: [5] };      /* só sexta */
  assert.equal(R.dentroDoHorario(f, em(4, '21:00')), true);    /* sexta 21h */
  assert.equal(R.dentroDoHorario(f, em(5, '01:30')), true);    /* madrugada de sábado = sexta */
  assert.equal(R.dentroDoHorario(f, em(5, '02:00')), false);
  assert.equal(R.dentroDoHorario(f, em(5, '09:00')), false);   /* sábado */
  assert.equal(R.dentroDoHorario({ inicio: '08:00', fim: '02:00' }, em(5, '05:00')), false);
});

test('intervalo, validade na fila e repetidos', () => {
  const f = { inicio: '00:00', fim: '00:00', intervaloMin: 5, maxEsperaMin: 60 };
  const t = em(5, '10:00');
  assert.equal(R.podeEnviar(f, t, t - 4 * 60e3), false);
  assert.equal(R.podeEnviar(f, t, t - 5 * 60e3), true);
  assert.equal(R.venceu(f, { chegou: t - 61 * 60e3 }, t), true);
  assert.equal(R.venceu({ maxEsperaMin: 0 }, { chegou: 0 }, t), false);
  const env = [{ chave: R.chaveDoProduto('Bico  Bambu!'), em: t - 11 * 3600e3 }];
  assert.equal(R.repetido(env, R.chaveDoProduto('bico bambu'), t), true);
  assert.equal(R.repetido(env, R.chaveDoProduto('bico bambu'), t + 2 * 3600e3), false);
  assert.deepEqual(R.previsoes(f, [1, 2], t, t - 60e3), [t + 4 * 60e3, t + 9 * 60e3]);
});

test('classifica oferta, lista de cupons e mensagem sem link', () => {
  assert.equal(classifica(P, 'Bico R$ 10 https://meli.la/1abc').tipo, 'oferta');
  assert.equal(classifica(P, 'Bom dia, grupo!').tipo, 'ignorar');
  assert.equal(classifica(P, '🎟️ Cupom MAKER10: 10% OFF\nVálido em todo site\nhttps://www.mercadolivre.com.br/social/fulano/lists/123').tipo, 'cupom');
  assert.equal(viraCupom(P, '🎟️ cupom ABC123\nhttps://meli.la/x', 'lista'), true);
});

const CONV = { titulo: 'Filamento pla bambu 1kg', curto: 'https://meli.la/NOSSO', foto: 'https://http2.mlstatic.com/x.jpg', antes: 129.9, desconto: 23 };
test('oferta sai com o Template, o nosso link e os códigos à parte', () => {
  const msg = '🔥 FILAMENTO PLA BAMBU por R$ 99,90\n🎟️ Use o cupom BAMBU10\nhttps://meli.la/DELES';
  const o = montaOferta(P, msg, CONV, '{titulo}\n[De {de}] Por {preco}\n{cupom}\n{link}');
  assert.equal(o.mensagens[0].tipo, 'imagem');
  assert.equal(o.mensagens[0].url, CONV.foto);
  assert.equal(o.mensagens[0].texto.replace(/\u00a0/g, ' '), 'Filamento PLA bambu 1kg\nDe R$ 129,90 Por R$ 99,90\nBAMBU10\nhttps://meli.la/NOSSO');
  assert.ok(!o.mensagens[0].texto.includes('DELES'));
  assert.equal(o.mensagens.length, 1);                 /* código só dentro do post */
  const sem = montaOferta(P, 'Bico R$ 10 https://meli.la/1', { ...CONV, foto: '' }, '');
  assert.equal(sem.mensagens[0].tipo, 'texto');
  assert.ok(sem.mensagens[0].texto.includes('https://meli.la/NOSSO'));
});

test('lista de cupons usa o Template de Cupom e o nosso link fixo', () => {
  const msg = '🎟️ Cupom MAKER10: 10% OFF acima de R$ 99\n🎟️ Cupom FRETE20: R$ 20 OFF\nAtive aqui: https://www.mercadolivre.com.br/social/deles/lists/1';
  const c = montaCupom(P, msg, '{cupons}\n{link}', '', 'https://x/cupom.jpg');
  assert.equal(c.mensagens[0].texto, 'MAKER10: 10% OFF acima de R$ 99\nFRETE20: R$ 20 OFF\n' + P.LINK_FIXO_PADRAO);
  assert.deepEqual([...c.codigos], ['MAKER10', 'FRETE20']);
  assert.equal(c.mensagens.length, 1);
});

test('foto do produto ganha a faixa Nosso Projeto 3D em cima', async () => {
  const foto = await sharp({ create: { width: 500, height: 500, channels: 3, background: '#3a7bd5' } }).jpeg().toBuffer();
  const m = await sharp(await comMarca(foto)).metadata();
  assert.equal(m.width, 1000);
  assert.equal(m.height, 150 + 1000);
});

test('mesmo produto só passa de novo se vier mais barato', () => {
  const t = em(5, '15:00'), ch = R.chaveDoProduto('Filamento PLA 1kg');
  const env = [{ chave: ch, em: t - 6 * 3600e3, preco: 89.9 }];
  assert.equal(R.decideRepetido(env, [], ch, 'R$ 89,90', t).acao, 'barra');
  assert.equal(R.decideRepetido(env, [], ch, 'R$ 99,90', t).acao, 'barra');
  const b = R.decideRepetido(env, [], ch, 'R$ 79,90', t);
  assert.equal(b.acao, 'passa'); assert.match(b.baixou, /89,90.*79,90/);
  assert.equal(R.decideRepetido(env, [], ch, 'R$ 99,90', t + 7 * 3600e3).acao, 'passa');   /* passou das 12 h */
  const naFila = [{ chave: ch, preco: 'R$ 89,90' }];
  assert.equal(R.decideRepetido([], naFila, ch, 'R$ 79,90', t).acao, 'troca');
  assert.equal(R.decideRepetido([], naFila, ch, 'R$ 89,90', t).acao, 'barra');
  assert.equal(R.decideRepetido([{ chave: ch, em: t - 3600e3 }], [], ch, 'R$ 9,90', t).acao, 'barra');  /* envio antigo sem preço */
});

test('preço De só aparece quando é maior que o Por', () => {
  const tpl = '[De {de}] Por {preco}';
  const igual = montaOferta(P, 'Bico R$ 129,90 https://meli.la/X', { ...CONV, foto: '', antes: 129.9 }, tpl);
  assert.equal(igual.mensagens[0].texto.replace(/\u00a0/g, ' '), 'Por R$ 129,90');
  const menor = montaOferta(P, 'Bico R$ 129,90 https://meli.la/X', { ...CONV, foto: '', antes: 99 }, tpl);
  assert.ok(!menor.mensagens[0].texto.includes('De'));
  const maior = montaOferta(P, 'Bico R$ 1.099,90 https://meli.la/X', { ...CONV, foto: '', antes: 1299.9 }, tpl);
  assert.equal(maior.mensagens[0].texto.replace(/\u00a0/g, ' '), 'De R$ 1.299,90 Por R$ 1.099,90');
});

test('Template com "R$ {preco}" não repete o R$', () => {
  const o = montaOferta(P, 'Bico R$ 78,00 https://meli.la/X', { ...CONV, foto: '', antes: 78 }, '👀 De {de}\n✅ *Por R$ {preco}*');
  assert.equal(o.mensagens[0].texto.replace(/\u00a0/g, ' '), '✅ *Por R$ 78,00*');
});

test('marca em maiúscula no nome do produto não vira cupom', () => {
  const msg = '🔥 Filamento PLA VOOLT3D vermelho 1kg\n✅ R$ 104,31 no Pix\nhttps://meli.la/X';
  const o = montaOferta(P, msg, { ...CONV, titulo: 'Filamento PLA Vermelho Voolt3D High Speed 1kg', foto: '' }, '{titulo}\n[Cupom: {cupom}]\n{link}');
  assert.ok(!o.mensagens[0].texto.includes('Cupom'));
  assert.equal(o.mensagens.length, 1);
  const c = montaOferta(P, 'Filamento PLA 1kg R$ 99\nUse o cupom MAKER10\nhttps://meli.la/X', { ...CONV, foto: '' }, '[Cupom: {cupom}]');
  assert.equal(c.mensagens[0].texto, 'Cupom: MAKER10');
});

test('preço riscado do "De" não vira o preço de agora', () => {
  const P = carregaPagina(fileURLToPath(new URL('../../public/achadinhos/index.html', import.meta.url)));
  const d = P.ler('Impressora 3D Bambu Lab A1 Mini\n\nDe: ~R$ 4.500,00~ ❌\n*💸 Por: R$ 1.920,00  no Pix* 🔥\n\nhttps://meli.la/1u94tgy');
  assert.equal(d.preco, 'R$ 1.920,00 no Pix');
  assert.equal(P.numReais(P.precoDe(d.de, d.preco)), 4500);
  assert.equal(P.ler('Antes R$ 200\nAgora R$ 150 no pix').preco, 'R$ 150 no Pix');
  assert.equal(P.ler('Filamento R$ 89,90 em até 10x sem juros').de, 0);
});

test('linha de chamada do grupo ("*IMPRESSORA 3D EM OFERTA 🚨*") não vira o nome do produto', () => {
  assert.equal(P.ler('*IMPRESSORA 3D EM OFERTA 🚨*\n\nImpressora 3D Bambu Lab A1 Mini\n\n~De R$ 2.500~\nPor R$ 1.920\nhttps://meli.la/x').produto, 'Impressora 3D Bambu Lab A1 Mini');
  assert.equal(P.ler('🔥 *OFERTA RELÂMPAGO* 🔥\n*Filamento PLA Bambu Lab 1kg* por R$ 89,90').produto, 'Filamento PLA Bambu Lab 1kg');
  assert.equal(P.ler('🚨 ACHADINHO DO DIA 🚨\n\n🛍️ *Mesa Digitalizadora Wacom*\n💰 R$ 299').produto, 'Mesa Digitalizadora Wacom');
  assert.equal(P.ler('Confira a oferta🔥\nFilamento PLA Plus 1kg 1.75mm High Speed Preto\n\n*💸 Por: R$ 74,10 🔥*\n➡️ COMPRE: https://meli.la/x').produto, 'Filamento PLA Plus 1kg 1.75mm High Speed Preto');
  assert.equal(P.ler('> Parafuso que entra sozinho, pra montar a impressora sem sofrer.\n\n💥 *Parafusadeira De Impacto 21V Bivolt*\n\n🤑 *R$ 99,90*\n➡️ https://meli.la/x').produto, 'Parafusadeira De Impacto 21V Bivolt');
  assert.equal(P.ler('🛒 PROMO PRA QUEM IMPRIME 3D 🛒\n\n🔴😱 *PLA SEDA PRETO CUSTANDO SÓ R$87,39 CADA!* 🤯😱\n\n🎫 Com o cupom *LARCONECTADO*\n🛒 https://meli.la/x').produto, 'PLA Seda Preto');
  /* sem outra linha de nome, fica a primeira (como antes) */
  assert.equal(P.ler('Kit Promoção Bambu\nPor R$ 50').produto, 'Kit Promoção Bambu');
  assert.equal(P.ler('Fone JBL Tune 520BT por R$ 199').produto, 'Fone JBL Tune 520BT');
  /* asterisco, sublinhado e til do WhatsApp nunca vão pro nome */
  assert.equal(P.ler('*Filamento PETG* R$ 79').produto, 'Filamento PETG');
});

/* 6/12/2026: ofertas que saíram com o preço errado no NOSSOS ACHADINHOS */
test('preço por unidade não vira o preço do kit', () => {
  assert.equal(P.ler('⚡ *Kit 10 Saco À Vácuo 50x60cm*\n\n💸 *R$ 5,00* cada\n🚀 _Kit 10: R$ 49,99_\n\n🔖 Código: `ZTMELI`\n⚠️ Cupom só em compras acima de R$ 99,00\n🛒 https://meli.la/1CioaVe').preco, 'R$ 49,99');
  assert.equal(P.ler('💣 *Kit 47 De Acessorios*\n\n💵 *R$ 1,65* cada\n🚀 _Kit 47: R$ 77,51_\n\n🔖 Cupom: `ZTMELI`\n⚠️ 10% OFF só  em compras acima de R$ 99,00\n🛒 https://meli.la/1DBvW7L').preco, 'R$ 77,51');
  assert.equal(P.ler('⚡ *Kit 50 Tag Nfc*\n\n🤑 ~R$ 0,80~ ➜ *R$ 0,50* cada!\n🚀 _Kit 50:  R$ 25,00_\n🛒 https://meli.la/2Nz8QjS').preco, 'R$ 25,00');
  assert.equal(P.ler('*50 TAGS NFC REGRAVÁVEIS 📲*\n\nKit 50 Tags NFC NTAG 13,56MHz  Regraváveis  (R$ 0,60 por tag)\n\n*💸 Por: R$ 29,99* 🔥\n\n🛒 Compre aqui: https://meli.la/1afPDWe').preco, 'R$ 29,99');
});

test('valor da regra do cupom não vira preço', () => {
  const p1s = '*🔥 O MELHOR CUPOM PRA IMPRESSORA CARA!*\n\n*Impressora 3D Bambu Lab P1S Combo AMS*\n\n🎟️ Cupom *CACIFEDEZEMBRO*: *15% OFF, até R$ 1.000*, em produtos da loja Cacifebrand\n⏰ Vence amanhã, *07/12*!\n\n🔗 Link: https://www.mercadolivre.com.br/impressora-3d-bambu-lab-p1s-combo-ams/p/MLB33997681';
  assert.equal(P.ler(p1s).preco, '');
  const o = montaOferta(P, p1s, { ...CONV, preco: 6999, antes: null, foto: '' }, 'Por {preco}');
  assert.equal(o.preco, P.reais(6999));
  assert.equal(P.ler('Cupom OFFSEMPREML: 8% OFF acima de R$ 199, limite R$ 100\nBico https://meli.la/X').preco, '');
  assert.equal(P.ler('Hotend\n*💸 Por: R$ 124,00* 🔥\n🎟️ Cupom: *PROMOTECH* (8% OFF acima de R$ 199)\n🛒 https://meli.la/X').preco, 'R$ 124,00');
});

test('o "Por:" do começo da linha vence o preço do título', () => {
  assert.equal(P.ler('*MINI  RETÍFICA 76 EM 1 POR R$ 77 🛠️⚡*\n\nMini Retífica\n\nDe: ~R$ 149,99~ ❌\n*💸 Por: R$ 77,99* 🔥 (-48%).\n\n🛒 Compre aqui: https://meli.la/1a4ge43').preco, 'R$ 77,99');
  assert.equal(P.ler('*PLA VOOLT3D OUTLET R$ 64/KG 🧵🔥*\n\nFilamento\n\n*💸 Por: R$ 64,00* 🔥\n🛒 https://meli.la/X').preco, 'R$ 64,00');
});

test('preço muito abaixo do anúncio é barrado como suspeito', () => {
  assert.equal(R.precoSuspeito('R$ 1,65', { preco: 77.51 }).ok, false);
  assert.equal(R.precoSuspeito('R$ 5,00', { preco: 49.99 }).ok, false);
  assert.equal(R.precoSuspeito('R$ 1.000', { preco: 6999 }).ok, false);
  assert.equal(R.precoSuspeito('R$ 1,65', { antes: 337 }).ok, false);
  assert.equal(R.precoSuspeito('R$ 70,34', { preco: 78.15 }).ok, true);
  assert.equal(R.precoSuspeito('R$ 1.710,00 no Pix', { preco: 1899 }).ok, true);
  assert.equal(R.precoSuspeito('R$ 64,00', { antes: 159.9 }).ok, true);
  assert.equal(R.precoSuspeito('', { preco: 50 }).ok, true);
});

test('"cada" com "Levando N" continua sendo o preço (só o "Kit N:" troca)', () => {
  assert.equal(P.ler('⚡ *PLA Silk  Verde 1kg por R$ 155,48 cada*\n🛒 _Filamento Polymaker_\n\n💵 ~R$ 169,00~ ➜ *R$ 155,48 cada*\n🚀 _Levando 2: R$ 310,96_\n🔖 Use o cupom: `PROMOTECH`\n🔗 https://meli.la/15T3ZCZ').preco, 'R$ 155,48');
  assert.equal(P.ler('🚨 *Filamento Pla Fosforescente*\n\n💸 ~R$ 85,00~ ➜ *R$ 78,20* cada\n🚀 _Levando 3: R$ 234,60_\n> Ou  complete R$ 199 no carrinho\n🔗 https://meli.la/1Kchc7X').preco, 'R$ 78,20');
  assert.equal(P.ler('🔴💣 *BICO 0.4MM CUSTANDO SÓ R$51,34 CADA!* 🤯💣\n💵 8% OFF acima de R$199, limite R$100!\n✔️ 4 unidades por *R$205,34!*\n🔗 https://meli.la/28Z2Kg5').preco, 'R$ 51,34');
  assert.equal(P.ler('🔴⚡ *PETG PRETO POR SÓ R$49,17 CADA NO PIX!* 🤯⚡\n🤑 8% OFF acima de R$199, limite R$100!\n🔗 https://meli.la/2JPcHt2').preco, 'R$ 49,17 no Pix');
  assert.equal(P.ler('⚡ *50pcs. Imã De Neodímio*\n\n💵 *R$ 0,49* cada.\n📦 _Kit 50: R$ 24,60_\n🔖 Use o cupom: `ZTMELI`\n👉 https://meli.la/25ZtVvm').preco, 'R$ 24,60');
  assert.equal(P.ler('🛒 *Impressora Flashforge Creator 5*\n\n🤑 ~R$ 9.999,99~ ➜ *R$ 7.799,00*\n 18x de R$ 438,83 sem juros\n🛒 LINK: https://meli.la/2GtiPZv\nA VISTA: R$ 7.339,00').preco, 'R$ 7.799,00');
  assert.equal(P.ler('*PLA  BICOLOR LEVANDO 2 🧵🔥*\n\nFilamento PLA Bicolor (levando 2 unidades, R$ 97,00 cada)\n\n*💸 Por: R$ 97,00* 🔥\n🎟️ Cupom: *GMMELI* (15% OFF acima de R$ 159,90, mín. 2 un.)\n🛒 https://meli.la/1mn1zKY').preco, 'R$ 97,00');
});

test('resposta ao pedido de aprovação no particular', () => {
  assert.deepEqual(R.leResposta('SIM 12', [12]), { acao: 'sim', cod: 12 });
  assert.deepEqual(R.leResposta('sim, 12', [3, 12]), { acao: 'sim', cod: 12 });
  assert.deepEqual(R.leResposta('*Sim* nº 7', [7]), { acao: 'sim', cod: 7 });
  assert.deepEqual(R.leResposta('Não 12', [12]), { acao: 'nao', cod: 12 });
  assert.deepEqual(R.leResposta('nao12', [12]), { acao: 'nao', cod: 12 });
  assert.deepEqual(R.leResposta('12 25,00', [12]), { acao: 'sim', cod: 12, preco: '25,00' });
  assert.deepEqual(R.leResposta('12 R$ 1.299,90', [12]), { acao: 'sim', cod: 12, preco: '1.299,90' });
  assert.deepEqual(R.leResposta('preço 12: 49,99', [12]), { acao: 'sim', cod: 12, preco: '49,99' });
  assert.deepEqual(R.leResposta('sim', [5]), { acao: 'sim', cod: 5 });       /* um só esperando: vale sem número */
  assert.equal(R.leResposta('sim', [5, 6]), null);                           /* dois esperando: precisa do número */
  assert.equal(R.leResposta('bom dia, tudo bem?', [5]), null);
  assert.equal(R.leResposta('simbora', [5]), null);
  assert.deepEqual(R.leResposta('24', [24]), { acao: 'sim', cod: 24 });     /* só o número: manda assim */
  assert.deepEqual(R.leResposta('nº 24', [3, 24]), { acao: 'sim', cod: 24 });
});

/* 21/12/2026: pedido de aprovação mais claro, sem "NÃO 24" e com o preço da mensagem como sugestão */
test('pedido de aprovação mostra os preços lado a lado e sugere o da mensagem', () => {
  const original = '🔴🔥 *FILAMENTO PLA VELVET VOOLT3D PRETO 1KG POR R$94,90 A UNIDADE!* 🔥\n\n🎟️ Use o cupom *MELI3E* para chegar nesse valor!\n\n💰 R$40 OFF acima de R$399.\n\n🛒 https://meli.la/2AGYhD4';
  assert.equal(R.precoSugerido(original, 'R$ 40,00', 104.9), 94.9);
  assert.equal(R.precoSugerido('só R$ 1,65', 'R$ 1,65', 77.51), null);
  const t = R.textoAprovacao({ cod: 24, titulo: 'Filamento PLA Velvet Voolt3D Preto 1kg', preco: 'R$ 40,00', mlPreco: 104.9, original, origemNome: '#09 OFERTAS MUNDO 3D' });
  assert.match(t, /No post: \*R\$ 40,00\*/);
  assert.match(t, /No anúncio agora: \*R\$ 104,90\*/);
  assert.match(t, /aparece: \*R\$ 94,90\*/);
  assert.match(t, /\*24 94,90\*/);
  assert.doesNotMatch(t, /NÃO/);
  const semML = R.textoAprovacao({ cod: 3, titulo: 'X', preco: 'R$ 1,65', mlPreco: null, original: '' });
  assert.match(semML, /\*3 1,65\*/);
});

test('link que cai em outro produto no ML é barrado (8/12/2026)', () => {
  const errado = (texto, ml) => R.produtoBate(texto, P.ler(texto).produto, ml).ok === false;
  /* os três que saíram errados: impressora/velas na mensagem, filamento no link */
  assert.ok(errado('> Só restam 2! Nivelamento automático  pra começar sem dor de cabeça.\n\n💥 *Impressora 3d Creality Sparkx  I7 Nivelamento Automático 127/220v Branco*\n\n💵 ~R$ 2.687,00~ ➜ *R$ 2.487,70*\n\n🔖 Cupom: `KFMELI`\n🔗 https://meli.la/1dwyFoa', 'Filamento PET-G Bambu Lab PETG Basic Cinza 1kg para Impressora 3D'));
  assert.ok(errado('⚡ CORRE QUE TÁ BARATO ⚡\n\n🚨 *Impressora 3d Bambu Lab A2l 110v Pf005lus*\n\n💸 ~R$ 4.283,00~ ➜ *R$ 3.999,00*\n🔗 https://meli.la/2MuBw61', 'Filamento 3D Flashforge PETG Metálico Azul 1.75mm'));
  assert.ok(errado('🔥 OFERTA IMPERDÍVEL 🔥\n\n💥 *Kit 24 Mini Velas  LED Decorativas Artificial  Luz Quente A Bateria Festa Eventos Residencia*\n\n💵 *R$ 41,31* cada\n👉 https://meli.la/1hN31NG', 'Filamento PETG HF Preto 1kg Impressão Fabricação Nacional Voolt3D'));
  assert.ok(errado('💥 *Filamento Abs Preto 3d 1.75mm 1kg Sufilanex Impressora Preto*\n\n🤑 ~R$ 72,90~ ➜ *R$ 65,61* cada!\n🛒 https://meli.la/1hN31NG', 'Filamento PETG HF Preto 1kg Impressão Fabricação Nacional Voolt3D'));
  assert.ok(errado('*Estante de Aço Reforçada 2 Prateleiras 150kg por Nível Empilhável para Estoque Grafite BAFF*\nFilamento em promoção\n🔗 https://meli.la/x', 'Filamento 3D PETG Translúcido 1.75mm Rolo De 1kg Masterprint Cor Vermelho translúcido'));
  /* certos, mesmo com nomes bem diferentes */
  assert.equal(errado('*🎬Três WD-40: até para a gaveta que vive emperrada!*\n\n*Kit 3 Óleo Wd40 Multiusos - Desengripante Lubrifica 300ml*\n\n~De: R$ 125,00~\n💰 R$ 99,99\n\n🔗 Link: https://meli.la/x', 'Kit 3 Óleo Wd40 Multiusos - Desengripante Lubrifica 300ml'), false);
  assert.equal(errado('*FLASHFORGE PETG METÁLICO AZUL 💙*\n\nFilamento Flashforge Rapid PETG Metálico  Azul 1,75mm\n\nDe: ~R$ 257,62~ ❌\n*💸 Por: R$ 237,01*\n🛒 Compre aqui: https://meli.la/33EEEXb', 'Filamento 3D Flashforge PETG Metálico Azul 1.75mm'), false);
  assert.equal(errado('*Kit Mini Retífica Sem Fio 76 em 1 (lixar e dar acabamento em peças 3D)*\nR$ 89,90\nhttps://meli.la/x', 'Mini Retífica Portátil Kit Profissional 76 em 1 Potente Sem fio Recarregável'), false);
  assert.equal(R.produtoBate('qualquer coisa', 'x', '').ok, true);          /* sem título do ML: não julga */
});

test('preço mais do dobro do anúncio também é suspeito', () => {
  assert.equal(R.precoSuspeito('R$ 2.487,70', { preco: 109.9 }).ok, false);
  assert.equal(R.precoSuspeito('R$ 199,00', { preco: 109.9 }).ok, true);
});

/* 8/12/2026: "Cupom *OFERTAS* ou *OFFPRATECHCASA*" (dois códigos sem número) era lido como grito e o post da
   Bambu A1 Combo saiu com o preço do cupom e sem o cupom */
test('lista de códigos com "ou" e código que começa com número viram cupom', () => {
  const msg = '*BAMBU LAB A1 COMBO COM AMS LITE POR R$ 3.632!*\n\nImpressora 3D Bambu Lab A1 Combo com AMS Lite Multicor (A1C) 127/220V Prateado\n\n*💸 Por: R$ 3.632,00* 🔥\n\n🎟️ Cupom *OFERTAS* ou *OFFPRATECHCASA*\n\n⚠️ Confira o cupom no carrinho\n\n🛒 Compre aqui: https://meli.la/2QgaZ72';
  assert.equal(P.ler(msg).cupom, 'OFERTAS OFFPRATECHCASA');
  const o = montaOferta(P, msg, { ...CONV, titulo: 'Impressora 3D Bambu Lab A1 Combo Com AMS Lite Multicor', foto: '' }, '{titulo}\n[Cupom: {cupom}]\n{cupons}\n{link}');
  assert.match(o.mensagens[0].texto, /🎟️ OFERTAS\n🎟️ OFFPRATECHCASA/);
  assert.equal(o.codigos.join(' '), 'OFERTAS OFFPRATECHCASA');
  assert.equal(P.ler('Filamento PLA bom\n`🎟️ Use o cupom: PROMOTECH OU OFFSEMPREML`\nhttps://meli.la/x').cupom, 'PROMOTECH OFFSEMPREML');
  assert.equal(P.ler('Filamento PLA bom\n🎟️ Cupom PROMOTECH ou OFFSEMPREML: 8% OFF acima de R$ 199\nhttps://meli.la/x').regras.OFFSEMPREML, '8% OFF acima de R$ 199');
  assert.equal(P.ler('Filamento PLA bom\n🎟️ Cupom: *9LMELI* (10% OFF acima de R$159)\nhttps://meli.la/x').cupom, '9LMELI');
  /* Template sem campo de cupom: o código entra no fim do post */
  const semCampo = montaOferta(P, msg, { ...CONV, titulo: 'Impressora 3D Bambu Lab A1 Combo', foto: '' }, '{titulo}\n{link}');
  assert.match(semCampo.mensagens[0].texto, /🎟️ Cupom: OFERTAS ou OFFPRATECHCASA$/);
  /* grito continua não sendo cupom */
  assert.equal(P.ler('Filamento PLA bom\n*PETG MASTERPRINT VERMELHO COM CUPOM!*\nhttps://meli.la/x').cupom, '');
});

test('cupom: "Código: `X` ou `Y`", grito "OFF FULL" e regra sem asterisco nem parêntese (8/12/2026)', () => {
  const conv = { titulo: 'Filamento PLA Basic Preto 1kg', curto: 'https://meli.la/x', preco: 99.9 };
  const oferta = linha => montaOferta(P, `Filamento PLA Basic Preto 1kg\n🔥 Por: R$ 99,90\n${linha}\n👉 https://meli.la/abc123`, conv, null, false);
  assert.deepEqual([...oferta('🔖 Código: `OFERTATECHCASA` ou `PROMOMELI`').codigos], ['OFERTATECHCASA', 'PROMOMELI']);
  assert.deepEqual([...oferta('*🚨 CUPOM 15% OFF FULL NO MERCADO LIVRE 🔥*').codigos], []);
  const t = oferta('🎟️ Cupons: *OFERTATECHCASA* (10% OFF acima de R$199, limite R$150), a partir de 3 un.\n🎟️ Cupom *UDMELI* (R$40 OFF acima de R$399), Leve *5 unidades por R$86,90 cada.*').mensagens[0].texto;
  assert.match(t, /OFERTATECHCASA: 10% OFF acima de R\$199, limite R\$150, a partir de 3 un/);
  assert.match(t, /UDMELI: R\$40 OFF acima de R\$399, Leve 5 unidades por R\$86,90 cada/);
});

test('nome comprido do ML é cortado só no post; o título inteiro continua sendo a chave (8/12/2026)', () => {
  const longo = 'Filamento PLA Laranja 1Kg Voolt3D High Speed Premium Para Impressora 3D Fabricação Nacional 1,75mm Modelagem Criação de Objetos Peças Funcionais e Decorativas';
  assert.equal(P.nomeCurto(longo), 'Filamento PLA Laranja 1Kg Voolt3D High Speed Premium');
  assert.equal(P.nomeCurto('Impressora 3D Bambu Lab A1 Combo'), 'Impressora 3D Bambu Lab A1 Combo');
  const r = montaOferta(P, `${longo}\n🔥 Por: R$ 89,90\n👉 https://meli.la/abc123`, { titulo: longo, curto: 'https://meli.la/x', preco: 89.9 }, null, false);
  assert.match(r.mensagens[0].texto, /\*Filamento PLA Laranja 1Kg Voolt3D High Speed Premium\*/);
  assert.equal(r.titulo, longo);
});

/* 12/12/2026: "Por R$ 69,93" com "Use o cupom: 30% do 12.12" saiu sem o cupom, e o anúncio estava R$ 99,90 */
const MSG_1212 = 'DE CAIR O QUEIXO 😮🔥🔥\nFilamento Petg HF Preto 1kg Impressão Fabricação Nacional Voolt3D\n\nDe: ~R$ 135,00~ ❌\n*💸 Por: R$ 69,93 🔥* \n➡️ COMPRE: https://meli.la/22Gr3oe\nAcaba rapido!! aproveite enquanto tem!\n\n`🎟️ Use o cupom: 30% do 12.12`\n🎟️ Ative por aqui: https://melhorimpressora3d.com.br/go/ativarcupom/ 🛒\n\n#Anuncio';

test('cupom sem código: lê o que a mensagem diz e ignora conversa', () => {
  assert.equal(cupomSemCodigo(MSG_1212), '30% do 12.12');
  assert.equal(cupomSemCodigo('🎟️ Cupom *30% OFF Múltiplas Categorias* do Mercado Livre, aplicado automaticamente (mín. R$ 69)'), '30% OFF Múltiplas Categorias');
  assert.equal(cupomSemCodigo('*🚨 CUPOM DE R$ 150 OFF NO MERCADO LIVRE! 🎟️🔥*'), 'R$ 150 OFF');
  assert.equal(cupomSemCodigo('*PLA SILK VERDE COM CUPOM 💚✨*'), '');
  assert.equal(cupomSemCodigo('🏷️ Ative o cupom da loja no anúncio antes de comprar'), '');
  assert.equal(cupomSemCodigo('Corre! O cupom ou o preço promocional podem acabar a qualquer momento!'), null);
  assert.equal(cupomSemCodigo('🛍️ Vai comprar? Me manda o link antes, eu procuro cupom ou preço menor:'), null);
  assert.equal(cupomSemCodigo('Leve o seu🔥\n``\n🎟️ Ative por aqui: https://x.com/go/ativarcupom/'), null);
});

test('oferta com cupom sem código leva o cupom e onde pegar no app', () => {
  const conv = { titulo: 'Filamento Petg HF Preto 1kg Impressão Fabricação Nacional Voolt3D', preco: 99.9, curto: 'https://meli.la/1v2eHkm' };
  const post = montaOferta(P, MSG_1212, conv, '', false);
  const texto = post.mensagens[0].texto;
  assert.match(texto, /Esse preço é com o cupom \*30% do 12\.12\*/);
  assert.match(texto, /Pegue o cupom no app do Mercado Livre \(menu › Cupons\)/);
  assert.doesNotMatch(texto, /melhorimpressora3d/);              /* nunca o link do outro grupo */
  assert.equal(post.temCupom, true);
  assert.equal(R.confereAnuncio({ preco: post.preco, temCupom: post.temCupom }, null, 99.9).ok, true);
});

test('preço do post x anúncio do ML', () => {
  /* sem cupom e 30% abaixo: barra */
  assert.deepEqual(R.confereAnuncio({ preco: 'R$ 69,93', temCupom: false }, null, 99.9),
    { ok: false, motivo: 'o post diz R$ 69,93 sem cupom, mas o anúncio está R$ 99,90' });
  /* diferença pequena passa; Pix aceita até 20% */
  assert.equal(R.confereAnuncio({ preco: 'R$ 89,90', temCupom: false }, null, 99.9).ok, true);
  assert.equal(R.confereAnuncio({ preco: 'R$ 81,00', temCupom: false, pix: true }, null, 99.9).ok, true);
  /* a promoção acabou na fila: anúncio subiu mais de 5% */
  assert.deepEqual(R.confereAnuncio({ preco: 'R$ 69,93', temCupom: true }, 69.93, 99.9),
    { ok: false, motivo: 'o anúncio subiu de R$ 69,93 para R$ 99,90' });
  assert.equal(R.confereAnuncio({ preco: 'R$ 69,93', temCupom: true }, 99.9, 99.9).ok, true);
  /* sem preço do ML não dá para conferir */
  assert.equal(R.confereAnuncio({ preco: 'R$ 10,00', temCupom: false }, 50, null).ok, true);
});

test('oferta encerrada depois de enviada', () => {
  assert.equal(R.subiuDepois(69.9, 99.9), true);
  assert.equal(R.subiuDepois(99.9, 102), false);
  assert.equal(R.subiuDepois(99.9, null), false);
  assert.equal(R.textoOfertaAcabou('PETG HF Preto', 'R$ 69,93', '01:36', 99.9),
    '⚠️ *Oferta encerrada*\nPETG HF Preto\n\nO preço de R$ 69,93 que postamos às 01:36 acabou: agora o anúncio está R$ 99,90.\nSe ainda não comprou, confira o valor antes de fechar o pedido 🙏');
});
