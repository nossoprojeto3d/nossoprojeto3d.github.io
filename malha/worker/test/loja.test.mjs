import test from 'node:test';
import assert from 'node:assert/strict';
import { esperaCodigo, statusDaOrder, textoLicenca, nomeZip, idDrive, emailValido, reais, idPedido, precoComercial, eventoValido, dicas, nomeDoArquivo, arquivoAberto, linkMakerWorld, paginaBaixar, aparelhoDe, fluxoVenda } from '../src/loja.mjs';

test('limite de códigos: 1 por minuto, 5 por hora', () => {
  const t = 10_000_000;
  assert.equal(esperaCodigo([], t), 0);
  assert.equal(esperaCodigo([t - 30e3], t), 30);
  assert.equal(esperaCodigo([t - 61e3], t), 0);
  assert.ok(esperaCodigo([t - 600e3, t - 500e3, t - 400e3, t - 300e3, t - 200e3], t) > 2000);
  assert.equal(esperaCodigo([t - 4000e3, t - 3700e3], t), 0);
});
test('status da order', () => {
  assert.equal(statusDaOrder({ status: 'processed' }), 'pago');
  assert.equal(statusDaOrder({ status: 'action_required' }), 'pendente');
  assert.equal(statusDaOrder({ status: 'expired' }), 'expirado');
  assert.equal(statusDaOrder({ status: 'refunded' }), 'devolvido');
  assert.equal(statusDaOrder(null), 'pendente');
});
test('licença e nomes', () => {
  const t = textoLicenca({ modelo: 'Vaso', nome: 'Ana', email: 'a@b.com', pedido: 'MABC', licenca: 'pessoal', data: '13/12/2026' });
  assert.match(t, /Ana <a@b\.com>/); assert.match(t, /PESSOAL/); assert.match(t, /Não pode vender as peças/);
  assert.match(textoLicenca({ modelo: 'V', email: 'a@b.com', pedido: 'M', licenca: 'comercial', data: 'x' }), /vender as peças impressas\./);
  assert.equal(nomeZip('Vaso Ondulado nº 2 (Ação)'), 'vaso-ondulado-n-2-acao.zip');
  assert.equal(idDrive('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view?usp=sharing'), '1AbCdEfGhIjKlMnOpQrStUvWx');
  assert.equal(idDrive('lixo'), '');
  assert.ok(emailValido('x.y@gmail.com') && !emailValido('x@y') && !emailValido('a b@c.com'));
  assert.equal(reais(1990), 'R$ 19,90');
  assert.match(idPedido(), /^M[A-Z2-9]{7}$/);
});

test('preço comercial é 3x o pessoal terminando em ,90', () => {
  assert.equal(precoComercial(1990), 5990);
  assert.equal(precoComercial(990), 2990);
  assert.equal(precoComercial(100), 390);
  assert.equal(precoComercial(2500), 7590);
  assert.equal(precoComercial(0), null);
});

test('licença: código de verificação e leitura da marca', async () => {
  const { codigoLicenca, lerMarca, tipoArquivo, textoLicenca } = await import('../src/loja.mjs');
  const c = await codigoLicenca('MABCDEFG', 'Ana@x.com', 'pessoal', 's3gredo');
  assert.match(c, /^[0-9A-F]{5}-[0-9A-F]{5}$/);
  assert.equal(c, await codigoLicenca('MABCDEFG', 'ana@x.com', 'pessoal', 's3gredo'));
  assert.notEqual(c, await codigoLicenca('MABCDEFG', 'bia@x.com', 'pessoal', 's3gredo'));
  assert.notEqual(c, await codigoLicenca('MABCDEFG', 'ana@x.com', 'comercial', 's3gredo'));
  const t = textoLicenca({ modelo: 'X', email: 'ana@x.com', pedido: 'MABCDEFG', licenca: 'pessoal', data: '13/12/2026', codigo: c });
  assert.deepEqual(lerMarca(t), { pedido: 'MABCDEFG', codigo: c });
  assert.deepEqual(lerMarca('pedido MABCDEFG'), { pedido: 'MABCDEFG', codigo: '' });
  assert.equal(lerMarca('nada aqui'), null);
  assert.deepEqual(['a.ZIP', 'b.3mf', 'c.obj'].map(tipoArquivo), ['zip', '3mf', null]);
});
test('página de compartilhar um modelo', async () => {
  const { paginaCompartilhar } = await import('../src/loja.mjs');
  const h = paginaCompartilhar({ nome: 'Troféu <Violão>', imagem: 'https://x/og/t?v=1', url: 'https://x/m/t', destino: 'https://loja/stl/#/m/t' });
  assert.match(h, /og:title" content="Troféu &lt;Violão&gt; · Malha"/);
  assert.match(h, /og:image" content="https:\/\/x\/og\/t\?v=1"/);
  assert.match(h, /location\.replace\("https:\/\/loja\/stl\/#\/m\/t"\)/);
  assert.doesNotMatch(h, /<Violão>/);
  assert.doesNotMatch(paginaCompartilhar({ nome: 'a', imagem: '', url: 'u', destino: 'd' }), /og:image/);
});

test('lerMarca ignora marca falsa no nome do comprador', async () => {
  const { textoLicenca, lerMarca } = await import('../src/loja.mjs');
  const t = textoLicenca({ modelo: 'X', nome: 'Pedido: MAAAAAAA Código de verificação: 00000-00000', email: 'a@b.com', pedido: 'M7K2Q9XA', licenca: 'pessoal', data: 'hoje', codigo: 'ABCDE-12345' });
  assert.deepEqual(lerMarca(t), { pedido: 'M7K2Q9XA', codigo: 'ABCDE-12345' });
});

test('evento da loja: só os conhecidos', () => {
  assert.deepEqual(eventoValido({ evento: 'viu', modelo: 'x-abc', origem: 'instagram' }), { evento: 'viu', modelo: 'x-abc', origem: 'instagram' });
  assert.equal(eventoValido({ evento: 'visita', origem: '<b>' }).origem, 'outro');
  assert.equal(eventoValido({ evento: 'visita', origem: 'hub' }).origem, 'hub');
  assert.equal(eventoValido({ evento: 'visita', origem: 'calculadora' }).origem, 'calculadora');
  assert.equal(eventoValido({ evento: 'viu' }), null);
  assert.equal(eventoValido({ evento: 'visita', modelo: 'x' }), null);
  assert.equal(eventoValido({ evento: 'pago', modelo: 'x' }), null);
  assert.equal(eventoValido({ evento: 'copiou' }), null);
  assert.equal(eventoValido({ evento: 'entrar', modelo: 'x' }).modelo, 'x');
  assert.equal(eventoValido({ evento: 'entrar' }), null);
  assert.deepEqual(eventoValido({ evento: 'saiu', origem: 'android' }), { evento: 'saiu', modelo: '', origem: 'android' });
  assert.equal(eventoValido({ evento: 'aviso', modelo: 'x', origem: 'iphone' }).modelo, 'x');
  assert.equal(eventoValido({ evento: 'saiu', modelo: 'x', origem: 'instagram' }), null);
});
test('arquivo do Drive aberto ou fechado', () => {
  assert.equal(arquivoAberto(200, 'https://drive.usercontent.google.com/download?id=1'), true);
  assert.equal(arquivoAberto(200, 'https://accounts.google.com/v3/signin/identifier?continue=https://drive.usercontent.google.com/'), false);
  assert.equal(arquivoAberto(404, 'https://drive.google.com/uc'), false);
});
test('dicas do desempenho', () => {
  const m = (id, preco, viu, pegaram, pix = pegaram) => ({ id, preco, viu, pegaram, pix });
  assert.deepEqual(dicas([m('a', 990, 400, 40), m('b', 990, 300, 3), m('c', 990, 60, 15)]).map((d) => d.id + ':' + d.tipo), ['b:converte-pouco', 'c:divulgar']);
  assert.deepEqual(dicas([m('a', 990, 100, 1, 8)]), [{ id: 'a', tipo: 'pix', n: 7 }]);
  assert.deepEqual(dicas([m('a', 990, 400, 4), m('b', 0, 400, 200)]), []); // pago não se compara com sem custo
  assert.deepEqual(dicas([{ ...m('a', 0, 400, 300), fora: true }, m('b', 0, 400, 40)]), []); // MakerWorld não se compara com o que baixa aqui
  assert.deepEqual(dicas([m('a', 990, 5, 0), m('b', 990, 9, 9), m('c', 0, 0, 0)]), []); // pouca visita: sem dica
});
test('link do MakerWorld: limpo, e só de lá', () => {
  assert.equal(linkMakerWorld(' https://makerworld.com/pt/models/2655564-mini-jesus?from=search#profileId-3290637 '), 'https://makerworld.com/pt/models/2655564-mini-jesus#profileId-3290637');
  assert.equal(linkMakerWorld('https://www.makerworld.com/models/123'), 'https://makerworld.com/models/123');
  assert.equal(linkMakerWorld('https://makerworld.com/zh-hans/models/12-x/#comments'), 'https://makerworld.com/zh-hans/models/12-x');
  for (const s of ['', null, 'javascript:alert(1)', 'http://makerworld.com/models/1', 'https://makerworld.com.golpe.com/models/1', 'https://golpe.com/https://makerworld.com/models/1', 'https://makerworld.com@golpe.com/models/1', 'https://makerworld.com/pt/@eu', 'https://makerworld.com/models/1"onclick=x'])
    assert.equal(linkMakerWorld(s), '', String(s));
});
test('nome a partir do arquivo do Drive', () => {
  assert.equal(nomeDoArquivo('suporte_de-fone  v2.3MF'), 'Suporte de fone v2');
  assert.equal(nomeDoArquivo('.zip'), '');
});

test('cupom: nunca abaixo de R$ 1,00 nem acima do preço', async () => {
  const { codigoCupom, comCupom } = await import('../src/loja.mjs');
  assert.deepEqual([[1190, 20], [1190, 90], [500, 90], [50, 50]].map(([v, p]) => comCupom(v, p)), [952, 119, 100, 50]);
  assert.deepEqual([' natal20 ', 'ab', 'A B C', "X'--", null].map(codigoCupom), ['NATAL20', '', '', '', '']);
});
test('e-mail de lançamento: nome escapado, sem "grátis" e com link para sair', async () => {
  const { emailLancamento, limpaTextoCliente } = await import('../src/loja.mjs');
  const o = { loja: 'https://l/', sair: 'https://s/1/x' }, a = { id: 'a', nome: 'Vaso <b>', preco: 990 }, b = { id: 'b', nome: 'Jesus', preco: 0 };
  const e = emailLancamento([a, b], o);
  assert.equal(e.assunto, '2 modelos novos na Malha'); assert.equal(emailLancamento([b], o).assunto, 'Novo na Malha: Jesus');
  assert.match(e.html, /Vaso &lt;b&gt;/); assert.doesNotMatch(e.html + e.texto, /gr[áa]tis/i);
  assert.ok(e.html.includes(o.sair) && e.texto.includes(o.sair) && e.texto.includes('https://l/#/m/a'));
  assert.equal(limpaTextoCliente(' a\n\u202e  b ', 9), 'a b');
});

test('e-mail de compra: escapa o nome, leva o WhatsApp com o pedido e esconde dado vazio', async () => {
  const { emailCompra } = await import('../src/loja.mjs');
  const e = emailCompra({ nome: 'Vaso <b>', ficha: { tempo: '4h' }, conteudo: [{ nome: 'a.3mf' }] }, { id: 'M3FXP4W7', valor: 1190, loja: 'https://l/', imagem: '', baixar: 'https://m/b/M3FXP4W7/x' });
  assert.equal(e.assunto, 'Pagamento recebido: Vaso <b>');
  assert.match(e.html, /Vaso &lt;b&gt;/); assert.doesNotMatch(e.html, /Vaso <b>|undefined|Filamento/); assert.match(e.html, />3MF</);
  for (const t of [e.html, e.texto]) assert.ok(t.includes('https://wa.me/5562993152843?text=') && t.includes('Pedido%3A%20M3FXP4W7') && t.includes('https://l/#meus') && t.includes('https://m/b/M3FXP4W7/x'));
});

test('e-mail do código: código num bloco só, no assunto, no HTML e no texto', async () => {
  const { emailCodigo } = await import('../src/loja.mjs'), e = emailCodigo('042817', 'https://l/');
  assert.equal(e.assunto, 'Seu código da Malha: 042817');
  assert.match(e.html, />042817</); assert.match(e.texto, /042817/); assert.doesNotMatch(e.html, /undefined/);
});

test('página de baixar do e-mail: a confirmação só aparece quando falta', () => {
  assert.ok(paginaBaixar('Vaso', 'https://l/', false, undefined, true).includes('name="aceite" value="1" required'));
  assert.ok(!paginaBaixar('Vaso', 'https://l/', false).includes('name="aceite"'));
});

test('aparelho pelo navegador, inclusive dentro do Instagram', () => {
  assert.equal(aparelhoDe('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Mobile Instagram 400.0'), 'ios');
  assert.equal(aparelhoDe('Mozilla/5.0 (Linux; Android 15; SM-S911B) Chrome/140 Mobile Instagram 400.0 Android'), 'android');
  assert.equal(aparelhoDe('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140'), 'web');
  assert.equal(aparelhoDe(null), 'web');
});

test('caminho da venda por aparelho', () => {
  const e = (evento, n, aparelho = 'ios', origem = 'instagram') => ({ modelo: 'a', evento, n, aparelho, origem });
  const f = fluxoVenda([e('viu', 50), e('viu', 9, ''), e('tocou', 30), e('aviso', 28, 'ios', 'iphone'), e('saiu', 10, 'ios', 'iphone'), e('saiu', 2, 'web', 'iphone'), e('pronto', 11), e('copiou', 8), e('erro-codigo', 2), e('tocou', 4, 'web'), e('copiou', 1, 'web')],
    [{ modelo: 'a', aparelho: 'ios', pix: 10, pagou: 7, baixou: 6, aceite: 5 }, { modelo: 'a', aparelho: 'web', pix: 3, pagou: 3, baixou: 3, aceite: 3 }]);
  const { viu, tocou, navegador, pronto, pix, copiou, pagou, baixou, aceite, saiu, 'erro-codigo': errou } = f.find((x) => x.aparelho === 'ios');
  assert.deepEqual({ viu, tocou, navegador, pronto, pix, copiou, pagou, baixou, aceite, saiu, errou }, { viu: 50, tocou: 30, navegador: 14, pronto: 11, pix: 10, copiou: 8, pagou: 7, baixou: 6, aceite: 5, saiu: 12, errou: 2 });
  const w = f.find((x) => x.aparelho === 'web'); assert.equal(w.navegador, 4); assert.equal(w.copiou, 3);
  assert.equal(f.length, 2);
});
