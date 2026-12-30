// Regras da loja sem rede nem banco (testadas em test/loja.test.mjs).

export const emailValido = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e || '');
export const normalizaEmail = (e) => String(e || '').trim().toLowerCase();

const ALFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem 0/O e 1/I, para ditar por WhatsApp
export function aleatorio(n, alfa = ALFA) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map((x) => alfa[x % alfa.length]).join('');
}
export const codigoEntrada = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
export const idPedido = () => 'M' + aleatorio(7);

export async function sha256(s) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');

// Pode mandar outro código? No máximo 1 por minuto e 5 por hora por e-mail. Devolve segundos de espera (0 = pode).
export function esperaCodigo(envios, agora) {
  const hora = envios.filter((t) => agora - t < 3600e3);
  if (hora.length && agora - Math.max(...hora) < 60e3) return Math.ceil((60e3 - (agora - Math.max(...hora))) / 1000);
  if (hora.length >= 5) return Math.ceil((3600e3 - (agora - Math.min(...hora))) / 1000);
  return 0;
}

// Situação do pedido a partir da order do Mercado Pago (API de Orders).
export function statusDaOrder(o) {
  const s = (o && o.status) || '';
  if (s === 'processed') return 'pago';
  if (s === 'expired') return 'expirado';
  if (s === 'cancelled' || s === 'failed') return 'cancelado';
  if (s === 'refunded' || s === 'charged_back') return 'devolvido';
  return 'pendente';
}

/* código de verificação da licença: só quem tem o SEGREDO gera; mudar pedido, e-mail ou licença muda o código */
export async function codigoLicenca(pedido, email, licenca, segredo) {
  const h = (await sha256(['licenca', pedido, normalizaEmail(email), licenca, segredo].join(':'))).toUpperCase();
  return h.slice(0, 5) + '-' + h.slice(5, 10);
}

/* acha pedido e código num arquivo marcado (texto da licença ou e-mail colado) */
export function lerMarca(texto) {
  const t = String(texto || '');
  const m = [...t.matchAll(/Pedido: (M[A-Z0-9]{7})[\s\S]{0,400}?verifica\S*: ([0-9A-F]{5}-[0-9A-F]{5})/g)].pop(); // a última: o nome do comprador vem antes das linhas reais
  if (m) return { pedido: m[1], codigo: m[2] };
  const p = t.match(/\b(M[A-Z0-9]{7})\b/);
  return p ? { pedido: p[1], codigo: '' } : null;
}

export function textoLicenca({ modelo, nome, email, pedido, licenca, data, codigo }) {
  const quem = nome ? `${nome} <${email}>` : email;
  const regras = licenca === 'comercial'
    ? ['Você pode imprimir este modelo quantas vezes quiser e vender as peças impressas.',
       'Não pode vender, compartilhar ou publicar os arquivos (3MF ou outros) deste pacote.']
    : ['Você pode imprimir este modelo para uso próprio ou para dar de presente.',
       'Não pode vender as peças impressas (para isso existe a licença comercial).',
       'Não pode vender, compartilhar ou publicar os arquivos (3MF ou outros) deste pacote.'];
  return [
    'MALHA, por Nosso Projeto 3D',
    'Licença de uso ' + (licenca === 'comercial' ? 'COMERCIAL' : 'PESSOAL'),
    '',
    'Modelo: ' + modelo,
    'Licenciado para: ' + quem,
    'Pedido: ' + pedido,
    'Data: ' + data,
    'Código de verificação: ' + codigo,
    '',
    ...regras.map((r) => '- ' + r),
    '',
    'Este arquivo identifica o comprador. Dúvidas: nossoprojeto3d.com.br/stl',
    '',
  ].join('\r\n');
}

// Nome do arquivo para o navegador: só letras simples, com a extensão do que foi pro Drive.
export const nomeZip = (nome, ext = 'zip') => (String(nome).normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'modelo') + '.' + ext;
// zip ou 3mf, pelo nome do arquivo no Drive (null = não aceito)
export const tipoArquivo = (nome) => ((String(nome || '').match(/\.(zip|3mf)$/i) || [])[1] || '').toLowerCase() || null;

// id do modelo a partir do nome (endereço da página do modelo)
export const slug = (nome) => nomeZip(nome).replace(/\.zip$/, '').slice(0, 60);

// "https://drive.google.com/file/d/ID/view" ou o próprio id
export function idDrive(s) {
  const t = String(s || '').trim();
  const m = t.match(/\/d\/([\w-]{20,})/) || t.match(/[?&]id=([\w-]{20,})/) || t.match(/^([\w-]{20,})$/);
  return m ? m[1] : '';
}

/* link de um modelo do MakerWorld, limpo (sem ?from=…) e com o perfil de impressão, se tiver; qualquer outro endereço vira '' */
export function linkMakerWorld(s) {
  const m = String(s || '').trim().match(/^https:\/\/(?:www\.)?makerworld\.com\/((?:[a-z]{2}(?:-[a-z]{2,4})?\/)?models\/\d+[\w-]*)\/?(?:\?[^#\s]*)?(#profileId-\d+)?(?:#\S*)?$/i);
  return m ? `https://makerworld.com/${m[1]}${m[2] || ''}` : '';
}

/* licença comercial: 3x o uso pessoal, arredondado para cima até terminar em ,90 (grátis não tem comercial) */
export function precoComercial(pessoal) {
  if (!pessoal) return null;
  const alvo = pessoal * 3, v = Math.ceil(alvo / 100) * 100 - 10;
  return v >= alvo ? v : v + 100;
}

/* página que o WhatsApp e as redes leem ao receber o link de um modelo (/m/ID): prévia com a foto e o nome dele;
   quem abre no navegador vai direto para a página do modelo na loja */
export const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function paginaCompartilhar({ nome, imagem, url, destino }) {
  const t = escHtml(nome + ' · Malha'), d = 'Arquivo 3D pronto para imprimir. Cada arquivo já foi impresso por nós antes de chegar até você.', ir = escHtml(destino);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${t}</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="${d}">
<meta property="og:type" content="product"><meta property="og:site_name" content="Malha · Nosso Projeto 3D"><meta property="og:title" content="${t}">
<meta property="og:description" content="${d}"><meta property="og:url" content="${escHtml(url)}">${imagem ? `<meta property="og:image" content="${escHtml(imagem)}"><meta name="twitter:image" content="${escHtml(imagem)}">` : ''}
<meta name="twitter:card" content="summary_large_image"><link rel="canonical" href="${ir}"><meta http-equiv="refresh" content="0;url=${ir}">
</head><body><script>location.replace(${JSON.stringify(destino).replace(/</g, '\\u003c')})</script><p><a href="${ir}">Abrir ${escHtml(nome)} na Malha</a></p></body></html>`;
}

/* contagem de uso da loja: só estes eventos e origens entram no banco */
// da tela do produto até o download; Pix gerado, pago, confirmação e baixado saem de pedidos e downloads
const DO_MODELO = ['viu', 'ficou', 'fotos', 'leu', 'cupom', 'quem', 'parecido', 'compartilhou', 'filamento', 'tocou', 'entrar', 'codigo', 'entrou', 'pronto', 'copiou', 'confirmar', 'ajuda', 'erro-email', 'erro-codigo', 'erro-compra', 'erro-baixar'];
/* iPhone e iPad: ios; o iPad que se apresenta como Mac conta como web */
export const aparelhoDe = (ua) => /android/i.test(ua || '') ? 'android' : /iphone|ipad|ipod/i.test(ua || '') ? 'ios' : 'web';
const ORIGENS_VISITA = ['instagram', 'whatsapp', 'facebook', 'google', 'tiktok', 'youtube', 'link', 'hub', 'calculadora', 'direto', 'outro'];
export function eventoValido(b) {
  const evento = String(b.evento || ''), modelo = String(b.modelo || '').slice(0, 80);
  if (evento === 'aviso' || evento === 'saiu') return ['iphone', 'android'].includes(b.origem) ? { evento, modelo, origem: b.origem } : null; // saída do Instagram: a origem é o aparelho; sem modelo, veio da tela de entrar
  if (modelo ? !DO_MODELO.includes(evento) : evento !== 'visita') return null; // visita é da loja; o resto é de um modelo
  return { evento, modelo, origem: ORIGENS_VISITA.includes(b.origem) ? b.origem : 'outro' };
}

/* caminho da venda (aba Desempenho), por modelo e aparelho. mt = metricas; pd = pessoas que geraram Pix, pagaram e baixaram.
   Só entra o que tem aparelho: a medição completa começou junto com ele (26/12/2026). */
const DETALHES = ['aviso', 'saiu', 'ficou', 'fotos', 'leu', 'parecido', 'quem', 'cupom', 'entrar', 'codigo', 'entrou', 'confirmar', 'ajuda', 'erro-email', 'erro-codigo', 'erro-compra', 'erro-baixar'];
export function fluxoVenda(mt, pd) {
  const l = {}, de = (modelo, aparelho) => l[modelo + ' ' + aparelho] ||= { modelo, aparelho, viu: 0, tocou: 0, pronto: 0, pix: 0, copiou: 0, pagou: 0, baixou: 0, aceite: 0, ...Object.fromEntries(DETALHES.map((d) => [d, 0])) };
  // 'saiu' conta no aparelho em que a pessoa estava no Instagram, mesmo que ela cole o link no computador
  for (const x of mt) if (x.aparelho && x.modelo) { const f = de(x.modelo, x.evento === 'saiu' ? (x.origem === 'iphone' ? 'ios' : 'android') : x.aparelho); if (x.evento in f) f[x.evento] += x.n; }
  for (const x of pd) Object.assign(de(x.modelo, x.aparelho), { pix: x.pix, pagou: x.pagou, baixou: x.baixou, aceite: x.aceite });
  return Object.values(l).map((f) => ({ ...f, navegador: Math.max(0, Math.min(f.tocou, f.tocou - f.aviso + f.saiu)), // fora do Instagram não há aviso: passa direto
    copiou: f.aparelho === 'web' ? f.pix : f.copiou })); // no computador se paga lendo o QR
}

/* resposta do Drive sem conta Google: terminou no próprio Drive = aberto para qualquer pessoa; no login do Google = fechado */
export const arquivoAberto = (status, url) => status === 200 && /^https:\/\/(drive|drive\.usercontent)\.google\.com\//.test(url);

/* dicas da aba Desempenho: cada modelo é comparado com os do mesmo tipo (pago com pago, sem custo com sem custo, MakerWorld com MakerWorld), e só com visita suficiente para não enganar */
export const VISITAS_PARA_DICA = 30;
export function dicas(modelos) {
  const l = [], taxa = (m) => m.pegaram / m.viu;
  for (const tipo of ['pago', 'sem', 'fora']) {
    const pago = tipo === 'pago', g = modelos.filter((m) => (m.fora ? 'fora' : m.preco ? 'pago' : 'sem') === tipo && m.viu >= VISITAS_PARA_DICA);
    const viu = g.reduce((s, m) => s + m.viu, 0), media = viu ? g.reduce((s, m) => s + m.pegaram, 0) / viu : 0, meio = viu / (g.length || 1);
    for (const m of g) {
      if (pago && m.pix - m.pegaram >= 3 && m.pix - m.pegaram > m.pegaram) l.push({ id: m.id, tipo: 'pix', n: m.pix - m.pegaram });
      else if (g.length > 1 && media && m.viu >= meio && taxa(m) < media / 2) l.push({ id: m.id, tipo: 'converte-pouco' });
      else if (g.length > 1 && m.viu < meio && m.pegaram >= 3 && taxa(m) > media * 1.5) l.push({ id: m.id, tipo: 'divulgar' });
    }
  }
  return l.slice(0, 4);
}

// "suporte_de-fone v2.3mf" → "Suporte de fone v2"
export const nomeDoArquivo = (a) => { const n = String(a || '').replace(/\.(zip|3mf)$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim(); return n.charAt(0).toUpperCase() + n.slice(1); };

// texto digitado pelo cliente: sem caracteres de controle nem os que invertem a leitura
export const limpaTextoCliente = (t, max) => String(t || '').replace(/[\x00-\x1f\x7f\x85\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, max);

/* cupom: código só com letras e números; o preço nunca passa do normal nem fica abaixo de R$ 1,00 */
export const codigoCupom = (s) => { const c = String(s || '').trim().toUpperCase(); return /^[A-Z0-9]{3,20}$/.test(c) ? c : ''; };
export const comCupom = (valor, pct) => Math.min(valor, Math.max(100, Math.round(valor * (100 - pct) / 100)));

/* peças dos e-mails da loja, no visual "Foto em destaque". O nome "malha" é texto e o símbolo é transparente, para o tema escuro do Gmail não deixar uma caixa clara. Em tabelas e com estilo em cada item: o Outlook e o Gmail ignoram o resto */
const quadro = (miolo) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e1e1dc;border-radius:16px;border-collapse:separate;overflow:hidden;margin:0 0 18px">${miolo}</table>`;
const fotoTopo = (imagem, nome) => (imagem ? `<tr><td align="center" bgcolor="#f0f0ec"><img src="${escHtml(imagem)}" alt="${escHtml(nome)}" width="558" style="display:block;width:100%;height:auto"></td></tr>` : '');
const botao = (href, cor, texto) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="${cor}" style="border-radius:10px"><a href="${escHtml(href)}" style="display:block;padding:15px 10px;color:#ffffff;font-weight:700;text-decoration:none">${texto}</a></td></tr></table>`;
const titulo = (texto) => `<div style="font-size:25px;line-height:1.2;font-weight:700">${texto}</div>`;
const moldura = (loja, miolo, rodape = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f6f6f3" style="background:#f6f6f3;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#111214"><tr><td align="center" style="padding:22px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;text-align:left"><tr><td>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px"><tr><td style="padding-right:6px"><img src="${escHtml(loja)}email-simbolo.png" alt="" width="28" height="21" style="display:block"></td><td style="font-family:Inter,Helvetica,Arial,sans-serif;font-size:23px;line-height:30px;font-weight:600;letter-spacing:-0.5px;color:#111214">malha</td></tr></table>
${miolo}
<div style="font-size:13px;color:#5d626b;text-align:center">${rodape}Malha, por Nosso Projeto 3D</div></td></tr></table></td></tr></table>`;

/* código de entrada: o código fica em texto, num bloco só, para dar para copiar e para o iPhone sugerir no teclado */
export function emailCodigo(codigo, loja) {
  const html = moldura(loja, quadro(`<tr><td align="center" style="padding:26px 20px;text-align:center">${titulo('Seu código para entrar')}
<div style="margin:18px 0;padding:16px 8px;background:#eef0fb;border-radius:12px;font-size:36px;line-height:1.2;font-weight:700;letter-spacing:6px">${codigo}</div>
<div>Ele vale por <b>10 minutos</b>.</div><div style="margin-top:6px;font-size:14px;color:#5d626b">Se não foi você, ignore este e-mail e não passe o código para ninguém.</div></td></tr>`));
  return { assunto: `Seu código da Malha: ${codigo}`, html, texto: `Seu código para entrar na Malha é ${codigo}. Ele vale por 10 minutos.\n\nSe não foi você, ignore este e-mail e não passe o código para ninguém.` };
}

/* código da conta da calculadora (repositório calculadora, worker/): marca Nosso Projeto 3D, não Malha */
export function emailCodigoCalculadora(codigo) {
  const html = `<div style="background:#e9e6f5;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f1147"><div style="max-width:480px;margin:auto;background:#ffffff;border-radius:16px;padding:28px 20px;text-align:center"><div style="font-size:14px;font-weight:700">Nosso Projeto 3D · Calculadora</div><div style="margin-top:14px;font-size:24px;line-height:1.2;font-weight:700">Seu código para entrar</div>
<div style="margin:18px 0;padding:16px 8px;background:#e9e6f5;border-radius:12px;font-size:36px;line-height:1.2;font-weight:700;letter-spacing:6px">${codigo}</div>
<div>Ele vale por <b>10 minutos</b>.</div><div style="margin-top:6px;font-size:14px;color:#5b5273">Se não foi você, ignore este e-mail e não passe o código para ninguém.</div></div></div>`;
  return { assunto: `Seu código da calculadora: ${codigo}`, html, texto: `Seu código para entrar na calculadora do Nosso Projeto 3D é ${codigo}. Ele vale por 10 minutos.\n\nSe não foi você, ignore este e-mail e não passe o código para ninguém.` };
}

export function emailCompra(m, { id, valor, loja, imagem, baixar }) {
  const f = m.ficha || {}, so3mf = m.conteudo && m.conteudo.length === 1 && /\.3mf$/i.test(m.conteudo[0].nome);
  const zap = 'https://wa.me/5562993152843?text=' + encodeURIComponent(`Oi! Comprei na Malha e preciso de ajuda com o arquivo.\nModelo: ${m.nome}\nPedido: ${id}`);
  const dados = [['Tempo', f.tempo], ['Filamento', f.filamento], ['Arquivo', so3mf ? '3MF' : 'ZIP']].filter((d) => d[1]);
  const html = moldura(loja, `${quadro(`${fotoTopo(imagem, m.nome)}<tr><td style="padding:22px 20px">
${titulo('Pagamento recebido. Seu arquivo está pronto!')}
<div style="margin:8px 0 18px;color:#5d626b"><b style="color:#111214">${escHtml(m.nome)}</b> · ${reais(valor)} no Pix</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e1e1dc;border-radius:10px;border-collapse:separate;margin:0 0 20px"><tr>${dados.map((d, i) => `<td style="padding:10px 12px;font-size:13px;color:#5d626b${i ? ';border-left:1px solid #e1e1dc' : ''}">${d[0]}<br><b style="font-size:16px;color:#111214">${escHtml(d[1])}</b></td>`).join('')}</tr></table>
${botao(baixar, '#5e6ad2', 'Baixar agora')}
<div style="margin-top:12px;font-size:14px;color:#5d626b;text-align:center">Este botão baixa sem entrar na conta e vale por 7 dias. Depois, o arquivo continua em <a href="${escHtml(loja)}#meus" style="color:#4652c2">Meus arquivos</a>.</div></td></tr>`)}
${quadro(`<tr><td style="padding:22px 20px"><b style="font-size:18px">Dúvida ou problema com o arquivo?</b>
<div style="margin:2px 0 14px;color:#5d626b">Fale direto com a gente: <a href="${escHtml(zap)}" style="color:#117a40;font-weight:700;text-decoration:none;white-space:nowrap">(62) 99315-2843</a></div>
${botao(zap, '#117a40', 'Chamar no WhatsApp')}</td></tr>`)}`, `Pedido ${escHtml(id)}<br>`);
  const texto = `Recebemos o seu Pix de ${reais(valor)}. Baixe ${m.nome} sem entrar na conta (vale por 7 dias): ${baixar}\nDepois, o arquivo continua em Meus arquivos: ${loja}#meus\nDúvida ou problema com o arquivo? Fale com a gente no WhatsApp, (62) 99315-2843: ${zap}\nPedido ${id}.`;
  return { assunto: `Pagamento recebido: ${m.nome}`, html, texto };
}

/* e-mail de lançamento: um ou vários modelos num e-mail só, com o link para sair da lista */
export function emailLancamento(modelos, { loja, sair }) {
  const varios = modelos.length > 1, preco = (m) => (m.preco ? reais(m.preco) : 'Sem custo'), link = (m) => `${loja}#/m/${encodeURIComponent(m.id)}`;
  const assunto = varios ? `${modelos.length} modelos novos na Malha` : `Novo na Malha: ${modelos[0].nome}`;
  const html = moldura(loja, `<div style="margin:0 0 16px">${titulo(varios ? 'Chegaram modelos novos' : 'Chegou modelo novo')}</div>` + modelos.map((m) => quadro(`${fotoTopo(m.imagem, m.nome)}<tr><td style="padding:20px">
<div style="font-size:20px;line-height:1.3;font-weight:700">${escHtml(m.nome)}</div><div style="margin:2px 0 16px;color:#5d626b">${preco(m)}</div>
${botao(link(m), '#5e6ad2', 'Ver o modelo')}</td></tr>`)).join(''),
    `Você recebe este aviso porque entrou na Malha com este <span style="white-space:nowrap">e-mail</span>.<br><a href="${escHtml(sair)}" style="display:inline-block;padding:8px;color:#5d626b">Não quero mais receber</a><br>`);
  const texto = `${varios ? 'Chegaram modelos novos na Malha' : 'Chegou modelo novo na Malha'}\n\n${modelos.map((m) => `${m.nome} (${preco(m)})\n${link(m)}`).join('\n\n')}\n\nNão quero mais receber: ${sair}`;
  return { assunto, html, texto };
}

/* página do botão "Baixar agora" do e-mail: só o toque no botão baixa, porque antivírus e provedores abrem os links sozinhos */
export function paginaBaixar(nome, loja, acabou, reembolsado, pedeAceite) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Baixar arquivo · Malha</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<style>body{font-family:Inter,system-ui,sans-serif;background:#f6f6f3;color:#111214;margin:0;display:grid;place-items:center;min-height:100vh;min-height:100dvh}main{width:100%;max-width:380px;box-sizing:border-box;padding:24px;text-align:center}h1{font-size:24px;line-height:1.25;overflow-wrap:anywhere}p{color:#5d626b;line-height:1.5}.bt,button{box-sizing:border-box;display:block;font:inherit;font-weight:500;line-height:24px;min-height:48px;width:100%;padding:12px;border:0;border-radius:8px;background:#5e6ad2;color:#fff;cursor:pointer;text-decoration:none}button:disabled{opacity:.6}small{display:block;font-size:14px;margin-top:16px}small a{color:#4652c2}label{display:flex;gap:10px;align-items:center;min-height:44px;margin:0 0 12px;text-align:left;font-size:15px;line-height:1.4}label input{flex:none;width:22px;height:22px;margin:0;accent-color:#5e6ad2}</style></head><body><main>
<img src="${escHtml(loja)}email-logo.png" alt="Malha" width="104" height="30">
${reembolsado ? `<h1>Esta compra foi reembolsada</h1><p>O valor do Pix foi devolvido, então o arquivo não está mais disponível para baixar. Ficou com dúvida? Fale com a gente.</p><a class="bt" href="https://wa.me/5562993152843?text=${escHtml(encodeURIComponent(`Oi! Tenho uma dúvida sobre um reembolso na Malha.\nPedido: ${reembolsado}`))}">Falar no WhatsApp</a>`
    : acabou ? `<h1>Este botão já venceu</h1><p>Ele vale por 7 dias e até 5 downloads. O arquivo continua na sua conta: entre com o e-mail da compra.</p><a class="bt" href="${escHtml(loja)}#meus">Ir para Meus arquivos</a>`
    : `<h1>${escHtml(nome)}</h1><p>Seu arquivo está pronto.</p><form method="post" onsubmit="const b=this.querySelector('button');setTimeout(()=>b.disabled=true);setTimeout(()=>b.disabled=false,4000)">${pedeAceite ? '<p>O reembolso vale até 7 dias, enquanto você não baixar. Arquivo com defeito, a gente corrige ou devolve.</p><label><input type="checkbox" name="aceite" value="1" required>Sei que, depois de baixar, não cabe desistência.</label>' : ''}<button>Baixar arquivo</button></form><p><small>Não baixou? Abra esta página no seu navegador, ou <a href="https://wa.me/5562993152843?text=${escHtml(encodeURIComponent(`Oi! Não consigo baixar meu arquivo na Malha.\nModelo: ${nome}`))}">chame a gente no WhatsApp</a>.</small></p>`}</main></body></html>`;
}

/* página do link "Não quero mais receber": só o botão muda algo, porque antivírus e provedores abrem os links sozinhos */
export function paginaSair(fora, loja, feito) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Avisos da Malha</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<style>body{font-family:Inter,system-ui,sans-serif;background:#f6f6f3;color:#111214;margin:0;display:grid;place-items:center;min-height:100vh}main{max-width:380px;padding:24px;text-align:center}h1{font-size:24px}p{color:#5d626b;line-height:1.5}button{font:inherit;font-weight:500;min-height:48px;width:100%;border:0;border-radius:8px;background:#5e6ad2;color:#fff;cursor:pointer}a{color:#4652c2;display:inline-block;padding:14px}</style></head><body><main>
<h1>${fora ? 'Você saiu da lista' : feito ? 'Você voltou para a lista' : 'Parar os avisos?'}</h1><p>${fora ? 'Não mandamos mais o aviso de modelo novo. Os e-mails de compra e o código de entrada continuam.' : feito ? 'Você volta a receber o aviso quando sair modelo novo.' : 'Você deixa de receber o aviso de modelo novo. Os e-mails de compra e o código de entrada continuam.'}</p>
${feito && !fora ? '' : `<form method="post">${fora ? '<input type="hidden" name="volta" value="1">' : ''}<button>${fora ? 'Voltar a receber' : 'Parar de receber'}</button></form>`}<a href="${escHtml(loja)}">Ir para a loja</a></main></body></html>`;
}
