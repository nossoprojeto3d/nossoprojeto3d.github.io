/**
 * Clima de Natal: faixa no topo e neve atrás da abertura. Tudo some sozinho a partir de NATAL_ATE,
 * sem precisar publicar de novo (o navegador confere a data). No próximo ano, é só trocar as datas e o texto.
 */
export const NATAL_ATE = "2026-12-26T00:00:00-03:00";
export const FAIXA_NATAL = {
  texto: "Presentes de Natal personalizados",
  // ex.: "Peça até 15/12 para receber antes do Natal". Vazio = sem prazo na faixa.
  prazo: "",
  botao: "Ver peças de Natal"
};
export const natalNoAr = () => Date.now() < new Date(NATAL_ATE).getTime();

/**
 * Época de Natal nas peças: de 1º de novembro a 25 de dezembro, todo ano, sem mexer em nada.
 * Fora dela, os queridinhos de Natal (código NAT-) não aparecem na página, mesmo marcados no catálogo.
 */
export function epocaDeNatal(hoje = new Date()) {
  const mes = hoje.getMonth() + 1;
  return mes === 11 || (mes === 12 && hoje.getDate() <= 25);
}
/** Tira as peças de Natal fora da época. Se só houver peças de Natal, devolve todas (melhor que uma vitrine vazia). */
export function pecasDaEpoca<T extends { codigo: string }>(pecas: T[], hoje = new Date()): T[] {
  if (epocaDeNatal(hoje)) return pecas;
  const outras = pecas.filter((p) => !/^NAT-/i.test(p.codigo));
  return outras.length ? outras : pecas;
}
