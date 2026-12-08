/* Usa a leitura de mensagem e o Template da própria página do app (public/achadinhos/index.html),
   para o espelho montar o post igual ao "Clonar oferta" sem manter uma cópia do código.
   Pega trechos entre comentários marcadores e roda numa caixa fechada (vm), com um localStorage de mentira em memória
   (assim a escolha das frases alterna casal/geral e não repete, como no app). */
import { readFileSync, statSync } from 'node:fs';
import vm from 'node:vm';

/* trecho que começa na linha que tem `de` e vai até antes da linha que tem `ate` */
function trecho(src, de, ate) {
  const i = src.indexOf(de), j = src.indexOf(ate, i + 1);
  if (i < 0 || j < 0) throw new Error(`a página mudou: não achei "${de}" … "${ate}"`);
  return src.slice(src.lastIndexOf('\n', i) + 1, src.lastIndexOf('\n', j) + 1);
}

const NOMES = ['ML', 'FRASES', 'FRASES_CUPOM', 'ABERTURAS', 'CHAMADA', 'LINK_FIXO_PADRAO', 'MODELO_PADRAO', 'ler', 'lerCupom', 'codigos',
  'pareceCupom', 'nomeML', 'nomeCurto', 'aplicaModelo', 'escolhe', 'reais', 'precoDe', 'numReais'];

export function carregaPagina(caminho) {
  const src = readFileSync(caminho, 'utf8');
  const codigo = [
    trecho(src, 'const ML = ', 'const HORA = '),
    trecho(src, 'const FRASES = [', 'const TITULOS = ['),
    trecho(src, '/* ---------- leitura da mensagem', '/* ---------- pedaços de tela'),
    trecho(src, 'const LINK_FIXO_PADRAO', 'const linkFixo'),
    trecho(src, 'const reais = ', 'function campoLink'),
    trecho(src, 'const MODELO_PADRAO = {', 'const CAMPOS = {'),
    trecho(src, 'function aplicaModelo(', 'const desconhecidos')
  ].join('\n');
  const guardado = new Map();
  const caixa = vm.createContext({
    S: {}, localStorage: { getItem: k => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)) }
  });
  const p = vm.runInContext(`${codigo}\n;({ ${NOMES.join(', ')} })`, caixa, { filename: 'achadinhos/index.html', timeout: 2000 });
  for (const n of NOMES) if (p[n] === undefined) throw new Error(`a página mudou: faltou ${n}`);
  return p;
}

/* recarrega quando o arquivo muda (o Junior publica um Template novo na página, o robô passa a usar) */
export function paginaViva(caminho) {
  let atual = carregaPagina(caminho), quando = statSync(caminho).mtimeMs;
  return () => {
    try {
      const m = statSync(caminho).mtimeMs;
      if (m !== quando) { atual = carregaPagina(caminho); quando = m; }
    } catch (e) { /* fica com a última que funcionou */ }
    return atual;
  };
}
