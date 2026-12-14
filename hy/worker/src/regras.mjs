/* Regras puras do HY (testadas em test/regras.test.mjs). */

// "7:42", "1:02:10" ou "462" → segundos; carga/reps: número com vírgula ou ponto
export function lerValor(tipo, txt) {
  const s = String(txt ?? '').trim().replace(',', '.');
  if (!s) return null;
  if (tipo === 'tempo') {
    if (!/^\d+(:\d{1,2}){0,2}$/.test(s)) return null;
    const p = s.split(':').map(Number);
    if (p.slice(1).some((x) => x > 59)) return null;
    const seg = p.reduce((a, x) => a * 60 + x, 0);
    return seg > 0 && seg < 6 * 3600 ? seg : null;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 10000 ? Math.round(n * 10) / 10 : null;
}

export function mostraValor(tipo, v) {
  if (v == null) return '';
  if (tipo !== 'tempo') return String(v).replace('.', ',') + (tipo === 'carga' ? ' kg' : '');
  const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), s = Math.round(v % 60);
  const dd = (x) => String(x).padStart(2, '0');
  return h ? `${h}:${dd(m)}:${dd(s)}` : `${m}:${dd(s)}`;
}

/* Ranking: tempo menor vence; carga/reps maior vence; empate, quem lançou antes.
   Fora do box (região/estado), quem estiver no top 10 sem vídeo há mais de 48 h sai da lista. */
export const PRAZO_VIDEO = 48 * 3600e3;
export function ordena(tipo, linhas, { exigeVideo = false, agora = Date.now() } = {}) {
  const l = [...linhas].sort((a, b) => (tipo === 'tempo' ? a.valor - b.valor : b.valor - a.valor) || a.criado - b.criado);
  const fora = [], ok = [];
  for (const r of l) {
    if (exigeVideo && ok.length < 10 && !r.video && agora - r.criado > PRAZO_VIDEO) { fora.push(r); continue; }
    ok.push({ ...r, pos: ok.length + 1, falta_video: exigeVideo && ok.length < 10 && !r.video });
  }
  return { lista: ok, fora };
}

export const mesDe = (t = Date.now()) => new Date(t - 3 * 3600e3).toISOString().slice(0, 7); // Brasília
export const hojeBR = (t = Date.now()) => new Date(t - 3 * 3600e3).toISOString().slice(0, 10);

export const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
export const REGIOES = { Norte: 'AC AP AM PA RO RR TO', Nordeste: 'AL BA CE MA PB PE PI RN SE', 'Centro-Oeste': 'DF GO MT MS', Sudeste: 'ES MG RJ SP', Sul: 'PR RS SC' };
export const regiaoDe = (uf) => Object.keys(REGIOES).find((r) => REGIOES[r].split(' ').includes(uf)) || null;

// evento no ar por N semanas a partir da aprovação, nunca depois do dia do evento
export function janelaEvento(semanas, dataEvento, hoje = hojeBR()) {
  const fim = new Date(Date.parse(hoje + 'T12:00:00Z') + semanas * 7 * 86400e3).toISOString().slice(0, 10);
  return { inicio: hoje, fim: fim < dataEvento ? fim : dataEvento };
}

export const linkSeguro = (u) => /^https:\/\/[^\s"'<>]{3,300}$/.test(String(u || '')) ? String(u) : '';
