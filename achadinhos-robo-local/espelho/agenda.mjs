/* Agenda do Nossos Achadinhos: mensagens e enquetes que o robô manda sozinho, num dia e hora da semana
   ("Bom dia + cupons" de segunda a sábado às 08:00, enquete toda terça às 12:00). Só funções puras
   (testes em test/agenda.test.mjs). Horário de Brasília, como as filas do espelho.

   Rotina (achadinhos_ajustes, chave 'agenda' = { rotinas: [...] }):
   { id, nome, ativa, tipo: 'mensagem' | 'enquete', texto, opcoes: [...], multipla, dias: [0..6] (0 = domingo), hora: 'HH:MM', destinos: [jid] } */
import { relogio } from './regras.mjs';

export const ATRASO_MAX_MIN = 30;   /* robô parado na hora certa: até 30 min depois ainda manda; passou disso, pula o dia */
const FUSO = 'America/Sao_Paulo';
export const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

const minutos = h => { const m = /^(\d{1,2}):(\d{2})$/.exec(h || ''); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
/* data de Brasília, AAAA-MM-DD */
export const dataDe = ms => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date(ms));

/* rotina pronta para sair? (ligada, com destino, texto ou enquete completos) */
export function valida(r) {
  if (!r || !r.id) return 'sem id';
  if (minutos(r.hora) == null) return 'hora inválida';
  if (!Array.isArray(r.dias) || !r.dias.length) return 'sem dia da semana';
  if (!(r.destinos || []).some(j => /@g\.us$/.test(j))) return 'sem grupo de destino';
  if (r.tipo === 'enquete') {
    const op = (r.opcoes || []).map(o => String(o).trim()).filter(Boolean);
    if (!String(r.texto || '').trim()) return 'enquete sem pergunta';
    if (op.length < 2 || op.length > 12) return 'enquete precisa de 2 a 12 opções';
    if (new Set(op).size !== op.length) return 'enquete com opção repetida';
  } else if (!String(r.texto || '').trim()) return 'mensagem vazia';
  return '';
}

/* as rotinas que devem sair agora: dia certo, hora já passou (há no máximo ATRASO_MAX_MIN) e ainda não saíram hoje.
   enviados = { [id]: 'AAAA-MM-DD' do último envio } */
export function vencidas(rotinas, agora, enviados = {}) {
  const { min, dia } = relogio(agora), hoje = dataDe(agora);
  return (rotinas || []).filter(r => {
    if (!r || r.ativa === false || valida(r)) return false;
    const h = minutos(r.hora);
    return r.dias.includes(dia) && min >= h && min - h <= ATRASO_MAX_MIN && enviados[r.id] !== hoje;
  });
}

/* próxima saída da rotina (ms), para a tela mostrar "Próxima: hoje 08:00" */
export function proxima(r, agora) {
  if (!r || r.ativa === false || valida(r)) return null;
  const h = minutos(r.hora), { min, dia } = relogio(agora);
  for (let d = 0; d <= 7; d++) {
    const dd = (dia + d) % 7;
    if (!r.dias.includes(dd) || (d === 0 && min >= h)) continue;
    return agora + (d * 1440 + h - min) * 60e3 - (agora % 60e3);
  }
  return null;
}

const saudacao = min => (min < 12 * 60 ? 'Bom dia' : min < 18 * 60 ? 'Boa tarde' : 'Boa noite');
/* troca os campos do texto; linha com campo vazio (ex.: {cupons} sem cupom no dia) some */
export function preenche(texto, agora, extra = {}) {
  const { min, dia } = relogio(agora);
  const [, m, d] = dataDe(agora).split('-');
  const campos = {
    saudacao: saudacao(min), dia_semana: DIAS[dia], data: `${d}/${m}`,
    hora: `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`,
    cupons: (extra.cupons || []).map(c => '🎟️ ' + c).join('\n'), ...extra.campos
  };
  return String(texto || '').split('\n').filter(l => {
    const usados = [...l.matchAll(/\{(\w+)\}/g)].map(x => x[1]).filter(k => k in campos);
    return !usados.length || usados.some(k => campos[k]);
  }).map(l => l.replace(/\{(\w+)\}/g, (t, k) => (k in campos ? campos[k] : t))).join('\n').trim();
}
