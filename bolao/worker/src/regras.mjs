// 6 dezenas diferentes de 1 a 60, em ordem; qualquer outra coisa vira null
export function lerNumeros(v) {
  if (!Array.isArray(v) || v.length !== 6 || new Set(v).size !== 6) return null;
  if (!v.every((n) => Number.isInteger(n) && n >= 1 && n <= 60)) return null;
  return [...v].sort((a, b) => a - b);
}
export const lerNome = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
// "José  Silva" e "jose silva" são a mesma pessoa
// só letras e números: acento, maiúscula, espaço, ponto ou emoji não criam outra pessoa
export const chaveNome = (nome) => nome.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
// jogos por pessoa, para ninguém levar mais de 3 partes do prêmio (a página tem o mesmo número em MAX)
export const MAX = 3;
