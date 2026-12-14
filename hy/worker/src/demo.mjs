/* Mundo de demonstração do HY: boxes, atletas, testes, resultados, treinos e eventos fictícios.
   Só quem está num box com demo = 1 vê esses dados; o ranking e os eventos de verdade nunca os mostram.
   O admin (ADMINS) entra como dono do box principal da demo e o mesmo e-mail com "-aluno" antes do @ entra como aluno dele (o código chega na caixa do admin). */
import { aleatorio } from '../../../malha/worker/src/loja.mjs';
import { hojeBR, regiaoDe } from './regras.mjs';

const BOXES = [ // o primeiro é o box principal (do admin)
  ['Forja Hybrid Club', 'Goiânia', 'GO', 16], ['Motor Box', 'Goiânia', 'GO', 9], ['Cerrado Athletics', 'Anápolis', 'GO', 8],
  ['Pulso Training', 'Brasília', 'DF', 9], ['Base Híbrida', 'São Paulo', 'SP', 10], ['Ritmo Box', 'Campinas', 'SP', 7],
  ['Ferro & Fôlego', 'Belo Horizonte', 'MG', 8], ['Atlas Híbrido', 'Rio de Janeiro', 'RJ', 7]];
const NOMES_M = 'Rafael,Bruno,Diego,Lucas,Thiago,Gabriel,Pedro,Mateus,Caio,Felipe,André,Rodrigo,Vinícius,Gustavo,Leonardo,Henrique,Igor,Marcelo,Daniel,Otávio'.split(',');
const NOMES_F = 'Júlia,Marina,Camila,Beatriz,Larissa,Fernanda,Amanda,Paula,Carolina,Letícia,Bianca,Isabela,Natália,Renata,Aline,Gabriela,Mariana,Vanessa'.split(',');
const SOBRE = 'S. T. M. R. A. L. C. P. F. B. G. N. V. D.'.split(' ');
export const TESTES = [
  { nome: '1 km + 100 wall balls', descricao: 'Corra 1 km e faça 100 wall balls (Open: 6 kg homens, 4 kg mulheres; Pro: 9 kg e 6 kg). Tempo total.', tipo: 'tempo', base: 470, var: 160 },
  { nome: 'Ski 1000 m', descricao: '1000 m no SkiErg, damper 6. Tempo.', tipo: 'tempo', base: 235, var: 60 },
  { nome: 'Wall ball em 5 min', descricao: 'Máximo de wall balls em 5 minutos, com as cargas da sua categoria.', tipo: 'reps', base: 115, var: 45 }];
const TREINOS = [
  ['Simulado curto', '4 rounds por tempo\n1000 m corrida\n20 wall balls\n15 burpee broad jumps\n250 m remo', 'tempo', 1500, 'Corrida leve 5 km em Z2\nMobilidade de quadril 10 min'],
  ['Motor', 'EMOM 30\n1. 15 cal ski\n2. 20 m sled push\n3. 12 wall balls', 'livre', 0, 'Academia: 4x8 agachamento búlgaro\n3x12 remada curvada'],
  ['Estações pesadas', 'Por tempo\n4x 25 m sled push\n4x 25 m sled pull\n200 m farmers carry\n100 m sandbag lunges', 'tempo', 840, 'Corrida 6x400 m, 1 min de pausa'],
  ['Força do dia', 'Levantamento terra\n5x5 subindo a carga\nAnote a carga da última série', 'carga', 120, 'Core: 3x 40 s prancha lateral'],
  ['Corrida + compromisso', '5 rounds por tempo\n800 m corrida\n30 walking lunges\n20 burpee broad jumps', 'tempo', 1680, 'Alongamento 15 min'],
  ['Remo e bola', '21-15-9\nCalorias no remo\nWall balls\nDepois: 2 km corrida', 'tempo', 900, 'Academia: 4x10 supino com halteres'],
  ['Descanso ativo', '40 min em Z2 (corrida, bike ou remo)\nTécnica de wall ball 10 min', 'livre', 0, 'Mobilidade de tornozelo e torácica 15 min']];
const EVENTOS = [
  ['Simulado de prova híbrida', 'Goiânia', 'GO', 8, 8990, 'Simulado completo com 8 estações e cronometragem por chip. Baterias de 30 em 30 min.'],
  ['Desafio de duplas Cerrado', 'Anápolis', 'GO', 15, 15990, 'Duplas mistas ou do mesmo sexo. Premiação para os 3 primeiros de cada categoria.'],
  ['Festival Híbrido Brasília', 'Brasília', 'DF', 24, 12990, 'Dois dias de prova, área de recuperação e feira de marcas.'],
  ['Workshop de sled e wall ball', 'Goiânia', 'GO', 11, 4990, 'Técnica das estações mais pesadas, com treino prático. Vagas limitadas.'],
  ['Corrida + força 10K', 'São Paulo', 'SP', 32, 9990, '10 km de corrida com 5 estações de força no percurso.'],
  ['Simulado noturno Forja', 'Goiânia', 'GO', 19, 6990, 'Pedido de exemplo esperando aprovação.'],
  ['Revezamento entre boxes', 'Belo Horizonte', 'MG', 40, 19990, 'Pedido de exemplo esperando aprovação.']];

function sorteio(semente) { let s = semente >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const somaDias = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const hashData = (d) => [...d].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/* Apaga e recria tudo da demo. Admins voltam ao box principal como dono; o "-aluno" deles como aluno. */
export async function recriaDemo(env, admins) {
  const db = env.DB, rnd = sorteio(2026), agora = Date.now();
  const q = (sql, ...p) => db.prepare(sql).bind(...p);
  await db.batch([
    q('delete from res_teste where usuario in (select u.id from usuarios u join boxes b on b.id = u.box where b.demo = 1) or teste in (select id from testes where demo = 1)'),
    q('delete from res_treino where treino in (select t.id from treinos t join boxes b on b.id = t.box where b.demo = 1)'),
    q('delete from story_reacoes where story in (select s.id from stories s join boxes b on b.id = s.box where b.demo = 1)'),
    q('delete from stories where box in (select id from boxes where demo = 1)'),
    q('delete from treinos where box in (select id from boxes where demo = 1)'),
    q('delete from eventos where demo = 1'), q('delete from testes where demo = 1'),
    q(`delete from sessoes where usuario in (select id from usuarios where email like '%@hy.demo')`),
    q(`delete from usuarios where email like '%@hy.demo'`),
    q('update usuarios set box = null, papel = ? where box in (select id from boxes where demo = 1)', 'aluno'),
    q('delete from boxes where demo = 1')]);
  const st = [];
  BOXES.forEach(([nome, cidade, uf], i) => st.push(q('insert into boxes (nome, cidade, estado, regiao, codigo, demo, criado) values (?,?,?,?,?,1,?)', nome, cidade, uf, regiaoDe(uf), 'DM' + aleatorio(4), agora - i)));
  TESTES.forEach((t) => st.push(q('insert into testes (mes, nome, descricao, tipo, demo, criado) values (?,?,?,?,1,?)', 'demo', t.nome, t.descricao, t.tipo, agora)));
  await db.batch(st);
  const boxes = (await q('select id from boxes where demo = 1 order by id').all()).results.map((b) => b.id);
  const testes = (await q('select id from testes where demo = 1 order by id').all()).results.map((t) => t.id);
  // atletas
  const us = []; let n = 0;
  BOXES.forEach(([, , , qtd], i) => { for (let k = 0; k < qtd; k++) {
    const f = rnd() < 0.4, nome = (f ? NOMES_F : NOMES_M)[Math.floor(rnd() * (f ? NOMES_F : NOMES_M).length)] + ' ' + SOBRE[Math.floor(rnd() * SOBRE.length)];
    us.push({ email: `atleta${++n}@hy.demo`, nome, sexo: f ? 'F' : 'M', categoria: rnd() < 0.25 ? 'pro' : 'open', box: boxes[i], papel: i === 0 && k < 2 ? 'coach' : 'aluno' });
  } });
  await db.batch(us.map((u) => q('insert into usuarios (email, nome, sexo, categoria, box, papel, criado) values (?,?,?,?,?,?,?)', u.email, u.nome, u.sexo, u.categoria, u.box, u.papel, agora)));
  for (const a of admins) {
    await db.batch([
      q('insert into usuarios (email, criado) values (?, ?) on conflict(email) do nothing', a, agora),
      q(`update usuarios set box = ?, papel = 'dono', nome = coalesce(nome, 'Nosso Projeto 3D'), sexo = coalesce(sexo, 'M') where email = ?`, boxes[0], a),
      q('insert into usuarios (email, criado) values (?, ?) on conflict(email) do nothing', alunoDe(a), agora),
      q(`update usuarios set box = ?, papel = 'aluno', nome = coalesce(nome, 'Aluno Demo'), sexo = coalesce(sexo, 'M') where email = ?`, boxes[0], alunoDe(a))]);
  }
  // resultados dos testes: alguns no top sem vídeo (antigos saem do ranking geral, recentes ficam "vídeo pendente")
  const todos = (await q('select u.id, u.sexo, u.categoria, u.email from usuarios u join boxes b on b.id = u.box where b.demo = 1').all()).results;
  const res = [];
  TESTES.forEach((t, ti) => todos.forEach((u) => {
    if (u.email.endsWith('@hy.demo') && rnd() < 0.15) return; // nem todo mundo fez todos os testes
    const nivel = rnd(), mais = (u.sexo === 'F' ? 0.14 : 0) + (u.categoria === 'pro' ? -0.1 : 0);
    let v = t.tipo === 'tempo' ? Math.round(t.base + t.var * (nivel + mais)) : Math.round(t.base + t.var * (0.5 - nivel - mais));
    const top = nivel < 0.18, semVideo = top ? rnd() < 0.35 : rnd() < 0.5;
    const criado = semVideo && top ? agora - (rnd() < 0.5 ? 72 : 5) * 3600e3 : agora - Math.floor(rnd() * 10 * 86400e3);
    res.push(q('insert into res_teste (teste, usuario, valor, video, criado) values (?,?,?,?,?)', testes[ti], u.id, v, semVideo ? null : 'https://www.instagram.com/', criado));
  }));
  for (let i = 0; i < res.length; i += 90) await db.batch(res.slice(i, i + 90));
  // treinos da última semana e de amanhã, e eventos
  const hoje = hojeBR();
  for (const b of boxes) for (let d = -7; d <= 1; d++) await garanteTreinoDemo(env, b, somaDias(hoje, d));
  await renovaEventosDemo(env, true);
  return { boxes: boxes.length, atletas: us.length, resultados: res.length };
}

export const alunoDe = (email) => email.replace('@', '-aluno@'); // fulano@x → fulano-aluno@x

/* Treino do dia num box da demo: se o coach não escreveu, entra um da lista, com resultados de alguns atletas. */
export async function garanteTreinoDemo(env, box, data) {
  const db = env.DB, hoje = hojeBR();
  if (data < somaDias(hoje, -60) || data > somaDias(hoje, 3)) return;
  if (await db.prepare('select 1 from treinos where box = ? and data = ?').bind(box, data).first()) return;
  const h = hashData(data), rnd = sorteio(h + box);
  let i = h % TREINOS.length;
  if (data === hoje && TREINOS[i][2] === 'livre') i = 0; // hoje sempre tem resultado, para a apresentação
  const [titulo, texto, tipo, base, comp] = TREINOS[i];
  await db.prepare('insert or ignore into treinos (box, data, titulo, texto, tipo, complementar, atualizado) values (?,?,?,?,?,?,?)').bind(box, data, titulo, texto, tipo, comp, Date.now()).run();
  if (tipo === 'livre' || data > hoje) return;
  const t = await db.prepare('select id from treinos where box = ? and data = ?').bind(box, data).first();
  const atletas = (await db.prepare(`select id from usuarios where box = ? and email like '%@hy.demo'`).bind(box).all()).results.filter(() => rnd() < 0.7);
  if (atletas.length) await db.batch(atletas.map((a) => db.prepare('insert or ignore into res_treino (treino, usuario, valor, criado) values (?,?,?,?)')
    .bind(t.id, a.id, Math.round(base * (tipo === 'tempo' ? 0.85 + rnd() * 0.45 : 0.6 + rnd() * 0.7)), Date.now())));
}

/* Eventos da demo sempre com data futura: os que passaram voltam para frente. */
export async function renovaEventosDemo(env, forca = false) {
  const db = env.DB, hoje = hojeBR();
  const vencido = await db.prepare('select 1 from eventos where demo = 1 and data < ?').bind(hoje).first();
  const tem = await db.prepare('select 1 from eventos where demo = 1').first();
  if (!forca && tem && !vencido) return;
  const autor = await db.prepare(`select id from usuarios where email like '%@hy.demo' order by id limit 1`).first();
  if (!autor) return;
  await db.prepare('delete from eventos where demo = 1').run();
  await db.batch(EVENTOS.map(([titulo, cidade, uf, dias, valor, desc], i) => {
    const data = somaDias(hoje, dias), noAr = i < 5;
    return db.prepare(`insert into eventos (autor, titulo, data, cidade, estado, valor, link, descricao, contato, imagem, semanas, status, inicio, fim, demo, criado) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?)`)
      .bind(autor.id, titulo, data, cidade, uf, valor, 'https://nossoprojeto3d.com.br/hy/', desc, '(62) 90000-0000', 'demo-' + (i + 1), 2, noAr ? 'no_ar' : 'pendente', noAr ? hoje : null, noAr ? data : null, Date.now() - i * 3600e3);
  }));
}

/* Stories da demo: fotos livres da Wikimedia (no KV como story-demo-1 a 7), com crédito na tela. */
const FOTOS_STORY = ['Ser Amantio di Nicolao (CC BY-SA 4.0', 'Nenad Stojkovic (CC BY 2.0', 'Knuckles (CC BY-SA 3.0', 'Petar Milošević (CC BY-SA 4.0',
  'Larry D. Moore (CC BY 4.0', 'ValeryGL (CC BY-SA 4.0', 'Ka23 13 (CC BY-SA 4.0'].map((a) => `Foto: ${a}, Wikimedia Commons)`);
export async function garanteStoriesDemo(env, box) {
  const db = env.DB, agora = Date.now();
  const n = await db.prepare(`select count(*) as n from stories s join usuarios u on u.id = s.usuario where s.box = ? and s.criado > ? and u.email like '%@hy.demo'`).bind(box, agora - 20 * 3600e3).first();
  if (n.n >= 4) return;
  const hoje = hojeBR();
  await garanteTreinoDemo(env, box, hoje);
  const t = await db.prepare('select id, titulo, tipo from treinos where box = ? and data = ?').bind(box, hoje).first();
  const res = t && t.tipo !== 'livre' ? (await db.prepare(`select r.usuario, r.valor from res_treino r join usuarios u on u.id = r.usuario where r.treino = ? and u.email like '%@hy.demo' order by ${t.tipo === 'tempo' ? 'r.valor' : '-r.valor'}`).bind(t.id).all()).results : [];
  const atletas = res.length ? res.map((r, i) => ({ id: r.usuario, resultado: t.tipo === 'tempo' ? `${Math.floor(r.valor / 60)}:${String(r.valor % 60).padStart(2, '0')}` : `${r.valor} kg`, pos: i + 1 }))
    : (await db.prepare(`select id from usuarios where box = ? and email like '%@hy.demo'`).bind(box).all()).results.map((u) => ({ id: u.id, resultado: '', pos: null }));
  const escolhidos = [0, 1, 3, 5, 6, 8, 10].map((i) => atletas[i]).filter(Boolean).slice(0, 6);
  const rnd = sorteio(box * 7 + hashData(hoje));
  await db.batch(escolhidos.map((a, i) => db.prepare('insert into stories (usuario, box, imagem, treino, resultado, pos, credito, criado) values (?,?,?,?,?,?,?,?)')
    .bind(a.id, box, 'story-demo-' + ((i + box) % 7 + 1), t ? t.titulo : 'Treino do dia', a.resultado, a.pos, FOTOS_STORY[(i + box) % 7], agora - (i * 95 + 10) * 60e3)));
  const novos = (await db.prepare('select id from stories where box = ? and criado > ? order by id desc limit ?').bind(box, agora - 20 * 3600e3, escolhidos.length).all()).results;
  const reac = [];
  for (const s of novos) for (const a of atletas) if (rnd() < 0.35) reac.push(db.prepare('insert or ignore into story_reacoes (story, usuario, emoji) values (?,?,?)').bind(s.id, a.id, rnd() < 0.6 ? 'fogo' : 'forca'));
  if (reac.length) await db.batch(reac);
}
