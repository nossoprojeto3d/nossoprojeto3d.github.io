/* Conexão com o WhatsApp pelo Baileys (WhatsApp Web), como um aparelho conectado do chip.
   A sessão fica numa pasta deste computador; ler o QR uma vez basta. */
import { rm } from 'node:fs/promises';
import makeWASocket, { useMultiFileAuthState, DisconnectReason, Browsers, prepareWAMessageMedia, normalizeMessageContent } from 'baileys';
import QRCode from 'qrcode';
import pino from 'pino';
import sharp from 'sharp';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36';
const LINK = /https?:\/\/[^\s*_~]+/i;

const meta = (html, prop) => {
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i'));
  const c = m && m[0].match(/content=["']([^"']*)["']/i);
  return c ? c[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'") : '';
};

/* Prévia do link do jeito do WhatsApp do celular: segue os redirecionamentos do meli.la até a página do produto
   (o Baileys sozinho não segue para outro domínio) e usa o og:image como imagem grande. */
export async function previaDoLink(link, upload) {
  const r = await fetch(link, { redirect: 'follow', headers: { 'user-agent': UA, 'accept-language': 'pt-BR,pt;q=0.9' }, signal: AbortSignal.timeout(8000) });
  const html = await r.text();
  const title = meta(html, 'og:title') || (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '';
  if (!title) return undefined;
  const info = { 'canonical-url': link, 'matched-text': link, title, description: meta(html, 'og:description') };
  const img = meta(html, 'og:image');
  if (img) {
    try {
      const bruta = Buffer.from(await (await fetch(img, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000) })).arrayBuffer());
      const jpg = await sharp(bruta).jpeg({ quality: 85 }).toBuffer();
      info.jpegThumbnail = await sharp(jpg).resize(192).jpeg({ quality: 60 }).toBuffer();
      if (upload) {
        const { imageMessage } = await prepareWAMessageMedia({ image: jpg }, { upload, mediaTypeOverride: 'thumbnail-link' });
        if (imageMessage) info.highQualityThumbnail = imageMessage;
      }
    } catch (e) { /* sem imagem, a prévia sai só com título */ }
  }
  return info;
}

/* texto de uma mensagem recebida (texto puro, texto com prévia ou legenda de foto/vídeo) */
export function textoDaMensagem(m) {
  const c = normalizeMessageContent(m && m.message) || {};
  return c.conversation || c.extendedTextMessage?.text || c.imageMessage?.caption || c.videoMessage?.caption || '';
}

/* opcoes.aoMensagem({ id, jid, texto, em }): mensagens novas de grupo que não fomos nós que mandamos (usado pelo espelho)
   opcoes.aoParticular({ id, jid, alt, texto }): mensagens novas no particular (respostas aos pedidos de aprovação) */
export function criaConexao(pasta, aoMudar = () => {}, opcoes = {}) {
  const logger = pino({ level: 'silent' });
  let sock = null, estado = 'desconectado', qrAtual = '', numero = '', ligando = null;

  async function liga() {
    if (ligando) return ligando;
    ligando = (async () => {
      const { state, saveCreds } = await useMultiFileAuthState(pasta);
      estado = 'conectando'; qrAtual = '';
      sock = makeWASocket({
        auth: state, logger, browser: Browsers.macOS('Chrome'),
        markOnlineOnConnect: false,   /* o celular do chip continua recebendo as notificações */
        syncFullHistory: false, shouldSyncHistoryMessage: () => false,
        generateHighQualityLinkPreview: true
      });
      sock.ev.on('creds.update', saveCreds);
      if (opcoes.aoMensagem || opcoes.aoParticular) sock.ev.on('messages.upsert', ({ messages, type }) => {
        /* 'append' = o que chegou enquanto o Mac estava sem internet (8/12/2026: a oferta das 17:07 da GC Makers se perdeu
           assim); só de grupo e de até 24 h. O robô conta o tempo na fila a partir da hora da mensagem. */
        if (type !== 'notify' && type !== 'append') return;
        for (const m of messages) {
          const jid = m.key?.remoteJid || '';
          if (m.key?.fromMe) continue;
          const texto = textoDaMensagem(m);
          if (!texto) continue;
          if (type === 'append' && (!jid.endsWith('@g.us') || Date.now() - Number(m.messageTimestamp || 0) * 1000 > 864e5)) continue;
          if (jid.endsWith('@g.us')) opcoes.aoMensagem({ id: m.key.id, jid, texto, em: Number(m.messageTimestamp || 0) * 1000 || Date.now() });
          /* conversa particular (resposta do Junior ou da Thai a um pedido de aprovação); o jid pode vir como @lid, e o
             número de telefone em remoteJidAlt */
          else if (opcoes.aoParticular && /@(s\.whatsapp\.net|lid)$/.test(jid))
            opcoes.aoParticular({ id: m.key.id, jid, alt: [m.key.remoteJidAlt, m.key.participantAlt, m.key.senderPn].filter(Boolean), texto });
        }
      });
      sock.ev.on('connection.update', async u => {
        if (u.qr) { qrAtual = await QRCode.toDataURL(u.qr, { margin: 1, width: 320 }); aoMudar('qr'); }
        if (u.connection === 'open') {
          estado = 'conectado'; qrAtual = '';
          numero = String(sock.user?.id || '').split('@')[0].split(':')[0];
          aoMudar('conectado');
        }
        if (u.connection === 'close') {
          const codigo = u.lastDisconnect?.error?.output?.statusCode;
          sock = null; ligando = null;
          if (codigo === DisconnectReason.loggedOut) {
            estado = 'desconectado'; numero = ''; qrAtual = '';
            await rm(pasta, { recursive: true, force: true });
            aoMudar('saiu');
          } else if (!state.creds.me && codigo !== DisconnectReason.restartRequired) {
            estado = 'desconectado'; qrAtual = '';  /* QR não foi lido a tempo: espera tocar em Conectar de novo */
          } else if (estado !== 'desconectado') {
            estado = 'conectando';
            setTimeout(() => liga().catch(() => {}), codigo === DisconnectReason.restartRequired ? 200 : 3000);
          }
        }
      });
    })();
    try { await ligando; } catch (e) { ligando = null; throw e; }
  }

  const pronto = () => { if (!sock || estado !== 'conectado') throw new Error('not connected'); return sock; };

  return {
    estado: () => estado,
    numero: () => numero,
    qr: () => qrAtual,
    liga,
    async grupos() {
      const l = await pronto().groupFetchAllParticipating();
      return Object.values(l).map(g => ({ jid: g.id, nome: g.subject || 'Grupo sem nome', membros: (g.participants || []).length || g.size || 0 }));
    },
    async enviaTexto(jid, texto) {
      const s = pronto(), link = (texto.match(LINK) || [])[0];
      let linkPreview;
      if (link) linkPreview = await previaDoLink(link, s.waUploadToServer).catch(() => undefined);
      await s.sendMessage(jid, linkPreview ? { text: texto, linkPreview } : { text: texto });
    },
    /* número de telefone (só dígitos, com 55) → jid do WhatsApp, ou null se não tem WhatsApp */
    async contato(num) { const [r] = await pronto().onWhatsApp(String(num).replace(/\D/g, '')); return r && r.exists ? r.jid : null; },
    async enviaImagem(jid, buffer, legenda) { await pronto().sendMessage(jid, { image: buffer, caption: legenda }); },
    /* enquete do WhatsApp: pergunta + 2 a 12 opções; multipla = cada pessoa pode marcar várias */
    async enviaEnquete(jid, pergunta, opcoes, multipla = false) {
      await pronto().sendMessage(jid, { poll: { name: pergunta, values: opcoes, selectableCount: multipla ? 0 : 1 } });
    },
    async sai() {
      const s = sock; estado = 'desconectado'; numero = ''; qrAtual = '';
      if (s) { try { await s.logout(); } catch (e) {} }
      sock = null; ligando = null;
      await rm(pasta, { recursive: true, force: true });
    }
  };
}
