/* HY (https://hy.auto-insta.workers.dev), atende a página nossoprojeto3d.com.br/hy/.
   Login (token no cabeçalho authorization: Bearer):
   POST /api/entrar {email}            código de 6 dígitos por e-mail (Brevo)
   POST /api/confirmar {email, codigo} → {token} (90 dias)
   GET  /api/eu                        usuário, box e se é admin
   POST /api/perfil {nome, sexo, categoria, codigo?, insta?, insta_publico?}   código = convite do box
   Treino (só quem tem box):
   GET  /api/treino?data=AAAA-MM-DD    treino do box + resultados do dia
   POST /api/treino {data, titulo, texto, tipo, complementar}   coach ou dono
   POST /api/treino/resultado {treino, valor}
   Ranking (testes fixos do mês, iguais para todos):
   GET  /api/ranking?teste=&escopo=box|regiao|estado&sexo=M|F&categoria=open|pro
   POST /api/ranking/resultado {teste, valor, video?}
   Stories (24 h, só do box; a foto vai em POST /api/imagem?ttl=story):
   GET  /api/stories · POST /api/stories {imagem} · POST /api/stories/reagir {story, emoji: fogo|forca} · POST /api/stories/apagar {story}
   Eventos (banners pagos por semana, aprovados pelo admin):
   GET  /api/eventos                   no ar hoje
   POST /api/eventos {...}             pedido (fica pendente)
   POST /api/imagem                    corpo = imagem até 1,5 MB → {chave}
   GET  /i/CHAVE                       imagem
   Box (dono): GET /api/box/membros · POST /api/box/papel {usuario, papel} · POST /api/box/remover {usuario} · POST /api/box/codigo (código novo)
   POST /api/conta/excluir {confirma: 'EXCLUIR'}   apaga a conta e tudo dela (LGPD)
   Admin (e-mails em ADMINS): GET /api/admin · POST /api/admin/box · POST /api/admin/teste · POST /api/admin/evento {id, status}
   Avisos no celular: POST /api/avisos {endpoint, p256dh, auth} · POST /api/avisos/sair {endpoint}
   POST /api/admin/demo                apaga e recria o mundo de demonstração (só o admin e o "-aluno" dele veem) */
import { emailValido, normalizaEmail, aleatorio, codigoEntrada, sha256, esperaCodigo } from '../../../malha/worker/src/loja.mjs';
import { recriaDemo, garanteTreinoDemo, renovaEventosDemo, garanteStoriesDemo, alunoDe } from './demo.mjs';
import { envia } from './push.mjs';
import { lerValor, mostraValor, ordena, mesDe, hojeBR, UFS, regiaoDe, REGIOES, janelaEvento, linkSeguro } from './regras.mjs';

const ORIGENS = ['https://nossoprojeto3d.com.br', 'http://localhost:4321'];
const DIA = 86400e3, LIMITE_EMAILS_DIA = 280, LIMITE_IP_HORA = 30;
const cors = (req) => {
  const o = req.headers.get('origin');
  return { 'access-control-allow-origin': ORIGENS.includes(o) ? o : ORIGENS[0], 'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, OPTIONS', vary: 'origin' };
};
const json = (req, d, status = 200) => Response.json(d, { status, headers: cors(req) });
const erro = (req, codigo, status = 400, extra = {}) => json(req, { erro: codigo, ...extra }, status);
const corpo = (req) => req.json().catch(() => ({}));
const um = (env, sql, ...p) => env.DB.prepare(sql).bind(...p).first();
const todos = async (env, sql, ...p) => (await env.DB.prepare(sql).bind(...p).all()).results;
const roda = (env, sql, ...p) => env.DB.prepare(sql).bind(...p).run();
const txt = (s, n) => String(s ?? '').trim().slice(0, n);
const admins = (env) => String(env.ADMINS || '').split(',').map(normalizaEmail).filter(Boolean);

/* ---------- avisos no celular ---------- */
// manda sem segurar a resposta; inscrição morta (app removido, aviso desligado) sai do banco
function avisa(env, usuarios, aviso) {
  if (!env.VAPID_JWK || !usuarios.length) return;
  env.ctx.waitUntil((async () => {
    const subs = await todos(env, `select * from avisos_push where usuario in (${usuarios.map(() => '?').join(',')})`, ...usuarios);
    await Promise.all(subs.map(async (sub) => {
      try { if (!(await envia(env, sub, aviso))) await roda(env, 'delete from avisos_push where endpoint = ?', sub.endpoint); } catch (e) { console.error('aviso', e); }
    }));
  })());
}
async function inscreve(req, env, u) {
  const b = await corpo(req);
  if (!/^https:\/\/[^\s]{10,800}$/.test(b.endpoint || '') || !/^[\w-]{80,100}$/.test(b.p256dh || '') || !/^[\w-]{16,30}$/.test(b.auth || '')) return erro(req, 'aviso');
  await roda(env, 'insert into avisos_push (endpoint, usuario, p256dh, auth, criado) values (?,?,?,?,?) on conflict(endpoint) do update set usuario = excluded.usuario, p256dh = excluded.p256dh, auth = excluded.auth',
    b.endpoint, u.id, b.p256dh, b.auth, Date.now());
  return json(req, { ok: true });
}

/* ---------- login ---------- */
async function usuario(req, env) {
  const tk = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!tk) return null;
  return um(env, 'select u.* from sessoes s join usuarios u on u.id = s.usuario where s.hash = ? and s.ate > ?', await sha256(tk), Date.now());
}

async function mandaEmail(env, para, assunto, html, texto) {
  const dia = hojeBR();
  const r0 = await um(env, 'select qtd from emails where dia = ?', dia);
  if ((r0 ? r0.qtd : 0) >= LIMITE_EMAILS_DIA) throw new Error('limite de e-mails');
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', headers: { 'api-key': env.BREVO_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ sender: { name: 'HY', email: env.REMETENTE }, to: [{ email: para }], subject: assunto, htmlContent: html, textContent: texto }),
  });
  if (!r.ok) throw new Error('brevo ' + r.status);
  await roda(env, 'insert into emails (dia, qtd) values (?, 1) on conflict(dia) do update set qtd = qtd + 1', dia);
}

async function entrar(req, env) {
  const email = normalizaEmail((await corpo(req)).email);
  if (!emailValido(email)) return erro(req, 'email-invalido');
  const t = Date.now();
  // até 30 códigos por hora por rede (o Wi-Fi do box conta como uma rede só): sem isso alguém gasta o limite diário de e-mails e trava o login de todos
  const ip = req.headers.get('cf-connecting-ip') || 'local', hora = Math.floor(t / 3600e3);
  const lim = await um(env, 'insert into limite_ip (ip, hora, n) values (?, ?, 1) on conflict(ip, hora) do update set n = n + 1 returning n', ip, hora);
  if (lim.n === 1) await roda(env, 'delete from limite_ip where hora < ?', hora - 24);
  if (lim.n > LIMITE_IP_HORA) return erro(req, 'espere', 429, { segundos: Math.ceil(((hora + 1) * 3600e3 - t) / 1000) });
  const c = await um(env, 'select envios from codigos where email = ?', email);
  const envios = c ? JSON.parse(c.envios) : [];
  const espera = esperaCodigo(envios, t);
  if (espera) return erro(req, 'espere', 429, { segundos: espera });
  const codigo = codigoEntrada();
  await roda(env, `insert into codigos (email, hash, ate, tentativas, envios) values (?,?,?,0,?)
    on conflict(email) do update set hash = excluded.hash, ate = excluded.ate, tentativas = 0, envios = excluded.envios`,
    email, await sha256(email + ':' + codigo + ':' + env.SEGREDO), t + 10 * 60e3, JSON.stringify([...envios.filter((x) => t - x < 3600e3), t]));
  if (env.CODIGO_NA_TELA === '1') return json(req, { ok: true, codigo }); // só no teste local (.dev.vars)
  try {
    const adm = admins(env), para = adm.find((a) => alunoDe(a) === email) || email; // aluno da demo recebe na caixa do admin
    await mandaEmail(env, para, `Seu código do HY: ${codigo}` + (para !== email ? ' (aluno demo)' : ''),
      `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px"><p>Seu código para entrar no HY é</p><p style="font-size:32px;font-weight:700;letter-spacing:6px">${codigo}</p><p>Vale por 10 minutos. Se não foi você, ignore este e-mail.</p></div>`,
      `Seu código para entrar no HY é ${codigo}. Vale por 10 minutos.`);
  } catch { return erro(req, 'email-falhou', 503); }
  return json(req, { ok: true });
}

async function confirmar(req, env) {
  const b = await corpo(req), email = normalizaEmail(b.email), codigo = String(b.codigo || '').replace(/\D/g, '');
  const c = await um(env, 'select * from codigos where email = ?', email);
  if (!c || !c.hash || c.ate < Date.now()) return erro(req, 'codigo-vencido');
  if (c.tentativas >= 5) return erro(req, 'tentativas', 429);
  if (await sha256(email + ':' + codigo + ':' + env.SEGREDO) !== c.hash) {
    await roda(env, 'update codigos set tentativas = tentativas + 1 where email = ?', email);
    return erro(req, 'codigo-errado', 400, { restam: 4 - c.tentativas });
  }
  await roda(env, 'update codigos set hash = null where email = ?', email);
  await roda(env, 'insert into usuarios (email, criado) values (?, ?) on conflict(email) do nothing', email, Date.now());
  // dono cadastrado pelo admin entra já no box dele
  const dono = await um(env, 'select id from boxes where dono_email = ? and ativo = 1', email);
  if (dono) await roda(env, `update usuarios set box = ?, papel = 'dono' where email = ? and box is null`, dono.id, email);
  // admin (e o "-aluno" dele) sem box cai no box principal da demonstração
  const adm = admins(env);
  if (adm.includes(email) || adm.map(alunoDe).includes(email)) {
    const semBox = await um(env, 'select 1 from usuarios where email = ? and box is null', email);
    const demo = await um(env, 'select id from boxes where demo = 1 order by id limit 1');
    if (semBox && !demo) await recriaDemo(env, adm);
    else if (semBox) await roda(env, `update usuarios set box = ?, papel = ?, nome = coalesce(nome, ?), sexo = coalesce(sexo, 'M') where email = ?`,
      demo.id, adm.includes(email) ? 'dono' : 'aluno', adm.includes(email) ? 'Nosso Projeto 3D' : 'Aluno Demo', email);
  }
  const u = await um(env, 'select id from usuarios where email = ?', email);
  const token = aleatorio(40, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
  await roda(env, 'insert into sessoes (hash, usuario, ate) values (?,?,?)', await sha256(token), u.id, Date.now() + 90 * DIA);
  return json(req, { token });
}

async function eu(req, env, u) {
  const box = u.box ? await um(env, 'select id, nome, cidade, estado, regiao, codigo from boxes where id = ?', u.box) : null;
  if (box && u.papel !== 'dono') delete box.codigo;
  return json(req, { id: u.id, email: u.email, nome: u.nome, sexo: u.sexo, categoria: u.categoria, insta: u.insta || '', insta_publico: !!u.insta_publico, papel: u.papel, box, admin: admins(env).includes(u.email) });
}

async function perfil(req, env, u) {
  const b = await corpo(req);
  const nome = txt(b.nome, 40), sexo = ['M', 'F'].includes(b.sexo) ? b.sexo : null, categoria = b.categoria === 'pro' ? 'pro' : 'open';
  if (nome.length < 2 || !sexo) return erro(req, 'perfil-incompleto');
  const insta = txt(b.insta, 40).replace(/^@+/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?].*$/, '').toLowerCase();
  if (insta && !/^[a-z0-9._]{1,30}$/.test(insta)) return erro(req, 'insta');
  let box = u.box;
  if (b.codigo) {
    const bx = await um(env, 'select id from boxes where codigo = ? and ativo = 1', txt(b.codigo, 12).toUpperCase());
    if (!bx) return erro(req, 'codigo-box');
    if (bx.id !== u.box) { box = bx.id; await roda(env, `update usuarios set papel = 'aluno' where id = ? and papel != 'dono'`, u.id); }
  }
  await roda(env, 'update usuarios set nome = ?, sexo = ?, categoria = ?, box = ?, insta = ?, insta_publico = ? where id = ?', nome, sexo, categoria, box, insta || null, insta && b.insta_publico ? 1 : 0, u.id);
  return eu(req, env, await um(env, 'select * from usuarios where id = ?', u.id));
}

const ehDemo = async (env, u) => !!(u && u.box && (await um(env, 'select demo from boxes where id = ?', u.box))?.demo);

/* ---------- treino do dia ---------- */
const podeTreino = (u) => u.papel === 'coach' || u.papel === 'dono';
async function treino(req, env, u, url) {
  const data = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('data') || '') ? url.searchParams.get('data') : hojeBR();
  if (await ehDemo(env, u)) await garanteTreinoDemo(env, u.box, data);
  const t = await um(env, 'select * from treinos where box = ? and data = ?', u.box, data);
  const res = t ? await todos(env, `select r.valor, r.criado, u.nome, u.id = ? as eu from res_treino r join usuarios u on u.id = r.usuario
    where r.treino = ? order by case when ? = 'tempo' then r.valor else -r.valor end, r.criado limit 100`, u.id, t.id, t.tipo) : [];
  return json(req, { data, treino: t, resultados: res.map((r, i) => ({ pos: i + 1, nome: r.nome || 'Atleta', eu: !!r.eu, valor: r.valor, texto: mostraValor(t.tipo, r.valor) })), pode_editar: podeTreino(u) });
}
async function salvaTreino(req, env, u) {
  if (!podeTreino(u)) return erro(req, 'sem-permissao', 403);
  const b = await corpo(req);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.data || '')) return erro(req, 'data');
  const texto = txt(b.texto, 3000), tipo = ['tempo', 'carga', 'livre'].includes(b.tipo) ? b.tipo : 'livre';
  if (!texto) return erro(req, 'treino-vazio');
  const antes = await um(env, 'select id, tipo from treinos where box = ? and data = ?', u.box, b.data);
  if (antes && antes.tipo !== tipo) await roda(env, 'delete from res_treino where treino = ?', antes.id); // resultado de tempo não vale como carga
  await roda(env, `insert into treinos (box, data, titulo, texto, tipo, complementar, autor, atualizado) values (?,?,?,?,?,?,?,?)
    on conflict(box, data) do update set titulo = excluded.titulo, texto = excluded.texto, tipo = excluded.tipo, complementar = excluded.complementar, autor = excluded.autor, atualizado = excluded.atualizado`,
    u.box, b.data, txt(b.titulo, 60), texto, tipo, txt(b.complementar, 2000), u.id, Date.now());
  // shortcut: só avisa o treino publicado no próprio dia; treino deixado pronto para amanhã não avisa (pediria um cron de manhã)
  if (!antes && b.data === hojeBR()) {
    const quem = (await todos(env, 'select id from usuarios where box = ? and id != ?', u.box, u.id)).map((r) => r.id);
    avisa(env, quem, { titulo: 'Treino do dia no ar', corpo: txt(b.titulo, 60) || texto.split('\n')[0].slice(0, 120), url: '#/treino', tag: 'treino' });
  }
  return json(req, { ok: true });
}
async function resultadoTreino(req, env, u) {
  const b = await corpo(req);
  const t = await um(env, 'select * from treinos where id = ? and box = ?', Number(b.treino), u.box);
  if (!t || t.tipo === 'livre') return erro(req, 'treino');
  const v = lerValor(t.tipo, b.valor);
  if (v == null) return erro(req, 'valor');
  const melhor = (a, b) => (t.tipo === 'tempo' ? a < b : a > b);
  const antes = await um(env, 'select valor from res_treino where treino = ? and usuario = ?', t.id, u.id);
  await roda(env, 'insert into res_treino (treino, usuario, valor, criado) values (?,?,?,?) on conflict(treino, usuario) do update set valor = excluded.valor, criado = excluded.criado', t.id, u.id, v, Date.now());
  // avisa só quem estava logo à frente e acabou de ser passado (um aviso por resultado)
  if (!antes || melhor(v, antes.valor)) {
    const l = await todos(env, `select usuario, valor from res_treino where treino = ? order by case when ? = 'tempo' then valor else -valor end, criado`, t.id, t.tipo);
    const i = l.findIndex((r) => r.usuario === u.id), prox = l[i + 1];
    if (prox && melhor(v, prox.valor) && (!antes || !melhor(antes.valor, prox.valor)))
      avisa(env, [prox.usuario], { titulo: `${u.nome || 'Alguém'} passou você`, corpo: `No ${t.titulo || 'treino do dia'} você agora é ${i + 2}º do box. Bora buscar?`, url: '#/treino', tag: 'passou-' + t.id });
  }
  return json(req, { ok: true });
}

/* ---------- ranking ---------- */
async function ranking(req, env, u, url) {
  const box = await um(env, 'select * from boxes where id = ?', u.box);
  // a demo tem testes próprios, que valem sempre como "deste mês"
  const testes = box.demo ? (await todos(env, 'select id, nome, descricao, tipo from testes where demo = 1 order by id')).map((t) => ({ ...t, mes: mesDe() }))
    : await todos(env, 'select id, nome, descricao, tipo, mes from testes where mes = ? and demo = 0 order by id', mesDe());
  const teste = testes.find((t) => t.id === Number(url.searchParams.get('teste'))) || testes[0];
  if (!teste) return json(req, { testes: [], teste: null, lista: [] });
  const escopo = ['box', 'regiao', 'estado'].includes(url.searchParams.get('escopo')) ? url.searchParams.get('escopo') : 'box';
  const sexo = ['M', 'F'].includes(url.searchParams.get('sexo')) ? url.searchParams.get('sexo') : (u.sexo || 'M');
  const categoria = url.searchParams.get('categoria') === 'pro' ? 'pro' : (url.searchParams.get('categoria') === 'open' ? 'open' : u.categoria);
  const filtro = escopo === 'box' ? ['b.id = ?', box.id] : escopo === 'estado' ? [`b.estado = ? and b.demo = ${box.demo ? 1 : 0}`, box.estado] : [`b.regiao = ? and b.demo = ${box.demo ? 1 : 0}`, box.regiao];
  const linhas = await todos(env, `select r.valor, r.video, r.criado, u.id = ? as eu, u.nome, b.nome as box from res_teste r
    join usuarios u on u.id = r.usuario join boxes b on b.id = u.box where r.teste = ? and u.sexo = ? and u.categoria = ? and ${filtro[0]}`,
    u.id, teste.id, sexo, categoria, filtro[1]);
  const { lista, fora } = ordena(teste.tipo, linhas, { exigeVideo: escopo !== 'box' });
  const meu = await um(env, 'select valor, video, criado from res_teste where teste = ? and usuario = ?', teste.id, u.id);
  const vista = (r) => ({ pos: r.pos, nome: r.nome || 'Atleta', box: r.box, eu: !!r.eu, texto: mostraValor(teste.tipo, r.valor), video: !!r.video, falta_video: !!r.falta_video });
  return json(req, { testes, teste, escopo, sexo, categoria, onde: escopo === 'box' ? box.nome : escopo === 'estado' ? box.estado : box.regiao,
    lista: lista.slice(0, 100).map(vista), eu_fora: fora.some((r) => r.eu), meu: meu && { ...meu, texto: mostraValor(teste.tipo, meu.valor) } });
}
async function resultadoTeste(req, env, u) {
  const b = await corpo(req);
  const t = await um(env, 'select * from testes where id = ? and ((demo = 0 and mes = ?) or (demo = 1 and ?))', Number(b.teste), mesDe(), (await ehDemo(env, u)) ? 1 : 0);
  if (!t) return erro(req, 'teste');
  const v = lerValor(t.tipo, b.valor);
  if (v == null) return erro(req, 'valor');
  const video = linkSeguro(b.video);
  if (b.video && !video) return erro(req, 'video');
  const antes = await um(env, 'select valor, video, criado from res_teste where teste = ? and usuario = ?', t.id, u.id);
  // só mandar o vídeo não reinicia o prazo de 48 h
  const criado = antes && antes.valor === v ? antes.criado : Date.now();
  await roda(env, 'insert into res_teste (teste, usuario, valor, video, criado) values (?,?,?,?,?) on conflict(teste, usuario) do update set valor = excluded.valor, video = excluded.video, criado = excluded.criado',
    t.id, u.id, v, video || null, criado);
  return json(req, { ok: true });
}

/* ---------- stories (24 h, só do box) ---------- */
const DIA_STORY = 24 * 3600e3, EMOJIS = ['fogo', 'forca'];
// treino de hoje, resultado e posição no box de quem posta
async function resultadoDeHoje(env, usuario, box) {
  const t = await um(env, 'select id, titulo, tipo from treinos where box = ? and data = ?', box, hojeBR());
  if (!t) return { treino: '', resultado: '', pos: null };
  const r = t.tipo === 'livre' ? null : await um(env, 'select valor from res_treino where treino = ? and usuario = ?', t.id, usuario);
  const pos = r ? (await um(env, `select count(*) as n from res_treino where treino = ? and ${t.tipo === 'tempo' ? 'valor < ?' : 'valor > ?'}`, t.id, r.valor)).n + 1 : null;
  return { treino: t.titulo || 'Treino do dia', resultado: r ? mostraValor(t.tipo, r.valor) : '', pos };
}
async function stories(req, env, u) {
  if (await ehDemo(env, u)) await garanteStoriesDemo(env, u.box);
  const l = await todos(env, `select s.id, s.usuario, s.imagem, s.treino, s.resultado, s.pos, s.credito, s.criado, us.nome, case when us.insta_publico = 1 then us.insta end as insta,
    (select count(*) from story_reacoes r where r.story = s.id and r.emoji = 'fogo') as fogo, (select count(*) from story_reacoes r where r.story = s.id and r.emoji = 'forca') as forca,
    (select group_concat(emoji) from story_reacoes r where r.story = s.id and r.usuario = ?) as minhas
    from stories s join usuarios us on us.id = s.usuario where s.box = ? and s.criado > ? order by s.criado`, u.id, u.box, Date.now() - DIA_STORY);
  const grupos = new Map(), apaga = podeTreino(u);
  for (const s of l) {
    if (!grupos.has(s.usuario)) grupos.set(s.usuario, { usuario: s.usuario, nome: s.nome || 'Atleta', insta: s.insta || '', eu: s.usuario === u.id, itens: [] });
    grupos.get(s.usuario).itens.push({ id: s.id, imagem: s.imagem, treino: s.treino, resultado: s.resultado, pos: s.pos, credito: s.credito, criado: s.criado,
      fogo: s.fogo, forca: s.forca, minhas: (s.minhas || '').split(',').filter(Boolean), pode_apagar: apaga || s.usuario === u.id });
  }
  // os meus primeiro, depois quem postou por último
  const lista = [...grupos.values()].sort((a, b) => b.eu - a.eu || b.itens.at(-1).criado - a.itens.at(-1).criado);
  return json(req, { stories: lista });
}
async function postaStory(req, env, u) {
  const b = await corpo(req);
  if (!/^[a-z0-9]{20}$/.test(b.imagem || '')) return erro(req, 'story-imagem');
  const n = await um(env, 'select count(*) as n from stories where usuario = ? and criado > ?', u.id, Date.now() - DIA_STORY);
  if (n.n >= 10) return erro(req, 'story-limite');
  const r = await resultadoDeHoje(env, u.id, u.box);
  await roda(env, 'insert into stories (usuario, box, imagem, treino, resultado, pos, criado) values (?,?,?,?,?,?,?)', u.id, u.box, b.imagem, r.treino, r.resultado, r.pos, Date.now());
  return json(req, { ok: true });
}
async function reageStory(req, env, u) {
  const b = await corpo(req);
  if (!EMOJIS.includes(b.emoji)) return erro(req, 'emoji');
  const s = await um(env, 'select id, usuario from stories where id = ? and box = ?', Number(b.story), u.box);
  if (!s) return erro(req, 'story');
  const tem = await um(env, 'select 1 from story_reacoes where story = ? and usuario = ? and emoji = ?', s.id, u.id, b.emoji);
  await roda(env, tem ? 'delete from story_reacoes where story = ? and usuario = ? and emoji = ?' : 'insert into story_reacoes (story, usuario, emoji) values (?,?,?)', s.id, u.id, b.emoji);
  // a tag igual por foto faz o aviso novo substituir o anterior no celular, sem empilhar
  if (!tem && s.usuario !== u.id) avisa(env, [s.usuario], { titulo: `${u.nome || 'Alguém'} reagiu ${b.emoji === 'fogo' ? '🔥' : '💪'} à sua foto`, corpo: 'Veja no HY', url: '#/treino', tag: 'story-' + s.id });
  return json(req, { ok: true });
}
async function apagaStory(req, env, u) {
  const b = await corpo(req);
  const s = await um(env, 'select id, usuario from stories where id = ? and box = ?', Number(b.story), u.box);
  if (!s || (s.usuario !== u.id && !podeTreino(u))) return erro(req, 'sem-permissao', 403);
  await env.DB.batch([env.DB.prepare('delete from story_reacoes where story = ?').bind(s.id), env.DB.prepare('delete from stories where id = ?').bind(s.id)]);
  return json(req, { ok: true });
}

/* ---------- eventos ---------- */
const EVENTO = 'id, titulo, data, cidade, estado, valor, link, descricao, imagem';
async function eventos(req, env) {
  const hoje = hojeBR(), demo = await ehDemo(env, await usuario(req, env));
  if (demo) await renovaEventosDemo(env);
  const l = await todos(env, `select ${EVENTO} from eventos where status = 'no_ar' and inicio <= ? and fim >= ? and demo = ? order by data`, hoje, hoje, demo ? 1 : 0);
  return json(req, { eventos: l, preco_semana: Number(env.PRECO_SEMANA || 4900) });
}
async function pedeEvento(req, env, u) {
  const b = await corpo(req);
  const e = { titulo: txt(b.titulo, 80), data: String(b.data || ''), cidade: txt(b.cidade, 50), estado: String(b.estado || ''), valor: Math.max(0, Math.round(Number(b.valor) * 100) || 0),
    link: linkSeguro(b.link), descricao: txt(b.descricao, 600), contato: txt(b.contato, 60), imagem: /^[a-z0-9]{20}$/.test(b.imagem || '') ? b.imagem : null, semanas: Math.min(8, Math.max(1, Number(b.semanas) || 1)) };
  if (e.titulo.length < 4 || !/^\d{4}-\d{2}-\d{2}$/.test(e.data) || e.data < hojeBR() || !e.cidade || !UFS.includes(e.estado) || e.contato.length < 8) return erro(req, 'evento-incompleto');
  if (!e.imagem) return erro(req, 'evento-imagem');
  await roda(env, 'insert into eventos (autor, titulo, data, cidade, estado, valor, link, descricao, contato, imagem, semanas, demo, criado) values (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    u.id, e.titulo, e.data, e.cidade, e.estado, e.valor, e.link, e.descricao, e.contato, e.imagem, e.semanas, (await ehDemo(env, u)) ? 1 : 0, Date.now());
  return json(req, { ok: true, total: e.semanas * Number(env.PRECO_SEMANA || 4900) });
}
async function imagem(req, env, url) {
  const tipo = req.headers.get('content-type') || '';
  if (!/^image\/(webp|jpeg|png)$/.test(tipo)) return erro(req, 'tipo');
  const buf = await req.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > 1.5 * 1024 * 1024) return erro(req, 'tamanho');
  const chave = aleatorio(20, 'abcdefghijklmnopqrstuvwxyz0123456789');
  // foto de story some sozinha do KV em 48 h (o story some da tela em 24 h)
  await env.IMGS.put(chave, buf, { metadata: { tipo }, ...(url.searchParams.get('ttl') === 'story' ? { expirationTtl: 2 * 86400 } : {}) });
  return json(req, { chave });
}

/* ---------- box (dono) ---------- */
async function membros(req, env, u) {
  if (u.papel !== 'dono') return erro(req, 'sem-permissao', 403);
  return json(req, { membros: await todos(env, 'select id, nome, email, papel from usuarios where box = ? order by papel, nome', u.box) });
}
async function papel(req, env, u) {
  if (u.papel !== 'dono') return erro(req, 'sem-permissao', 403);
  const b = await corpo(req);
  if (!['aluno', 'coach'].includes(b.papel)) return erro(req, 'papel');
  await roda(env, `update usuarios set papel = ? where id = ? and box = ? and papel != 'dono'`, b.papel, Number(b.usuario), u.box);
  return membros(req, env, u);
}

// tira o atleta do box (volta a escolher box no perfil); stories dele no box somem. Resultados ficam no histórico.
async function remove(req, env, u) {
  if (u.papel !== 'dono') return erro(req, 'sem-permissao', 403);
  const alvo = await um(env, `select id from usuarios where id = ? and box = ? and papel != 'dono'`, Number((await corpo(req)).usuario), u.box);
  if (!alvo) return erro(req, 'membro', 404);
  const st = await todos(env, 'select id, imagem from stories where usuario = ? and box = ?', alvo.id, u.box);
  await env.DB.batch([
    env.DB.prepare(`update usuarios set box = null, papel = 'aluno' where id = ?`).bind(alvo.id),
    env.DB.prepare('delete from story_reacoes where story in (select id from stories where usuario = ? and box = ?)').bind(alvo.id, u.box),
    env.DB.prepare('delete from stories where usuario = ? and box = ?').bind(alvo.id, u.box)]);
  await Promise.all(st.map((x) => env.IMGS.delete(x.imagem)));
  return membros(req, env, u);
}
async function novoCodigo(req, env, u) {
  if (u.papel !== 'dono') return erro(req, 'sem-permissao', 403);
  await roda(env, 'update boxes set codigo = ? where id = ?', aleatorio(6), u.box);
  return eu(req, env, u);
}

/* ---------- conta ---------- */
// LGPD: apaga tudo da pessoa. O box que ela é dona continua (os atletas não perdem o box).
async function excluiConta(req, env, u) {
  if ((await corpo(req)).confirma !== 'EXCLUIR') return erro(req, 'confirma');
  const imgs = [...await todos(env, 'select imagem from stories where usuario = ?', u.id), ...await todos(env, 'select imagem from eventos where autor = ? and imagem is not null', u.id)];
  const q = (sql, ...p) => env.DB.prepare(sql).bind(...p);
  await env.DB.batch([
    q('delete from story_reacoes where usuario = ? or story in (select id from stories where usuario = ?)', u.id, u.id),
    q('delete from stories where usuario = ?', u.id),
    q('delete from res_treino where usuario = ?', u.id),
    q('delete from res_teste where usuario = ?', u.id),
    q('delete from eventos where autor = ?', u.id),
    q('update treinos set autor = null where autor = ?', u.id),
    q('delete from avisos_push where usuario = ?', u.id),
    q('delete from sessoes where usuario = ?', u.id),
    q('delete from codigos where email = ?', u.email),
    q('update boxes set dono_email = null where dono_email = ?', u.email),
    q('delete from usuarios where id = ?', u.id)]);
  await Promise.all(imgs.map((x) => env.IMGS.delete(x.imagem)));
  return json(req, { ok: true });
}

/* ---------- admin ---------- */
async function admin(req, env) {
  const [boxes, testes, pend] = await Promise.all([
    todos(env, 'select b.*, (select count(*) from usuarios u where u.box = b.id) as atletas from boxes b order by demo, estado, nome'),
    todos(env, 'select * from testes order by mes desc, id'),
    todos(env, `select e.*, u.email from eventos e join usuarios u on u.id = e.autor where status = 'pendente' or (status = 'no_ar' and fim >= ?) order by criado desc`, hojeBR())]);
  return json(req, { boxes, testes, eventos: pend, regioes: Object.keys(REGIOES), mes: mesDe() });
}
async function adminBox(req, env) {
  const b = await corpo(req);
  const nome = txt(b.nome, 60), cidade = txt(b.cidade, 50), estado = String(b.estado || ''), dono = b.dono_email ? normalizaEmail(b.dono_email) : null;
  if (nome.length < 3 || !cidade || !UFS.includes(estado) || (dono && !emailValido(dono))) return erro(req, 'box-incompleto');
  if (b.id) await roda(env, 'update boxes set nome = ?, cidade = ?, estado = ?, regiao = ?, dono_email = ?, ativo = ? where id = ?', nome, cidade, estado, regiaoDe(estado), dono, b.ativo === false ? 0 : 1, Number(b.id));
  else await roda(env, 'insert into boxes (nome, cidade, estado, regiao, codigo, dono_email, criado) values (?,?,?,?,?,?,?)', nome, cidade, estado, regiaoDe(estado), aleatorio(6), dono, Date.now());
  if (dono) { // dono que já tem conta entra no box
    const bx = await um(env, 'select id from boxes where dono_email = ?', dono);
    await roda(env, `update usuarios set box = ?, papel = 'dono' where email = ?`, bx.id, dono);
  }
  return admin(req, env);
}
async function adminTeste(req, env) {
  const b = await corpo(req);
  const nome = txt(b.nome, 60), tipo = ['tempo', 'carga', 'reps'].includes(b.tipo) ? b.tipo : null, mes = /^\d{4}-\d{2}$/.test(b.mes || '') ? b.mes : mesDe();
  if (b.apagar) await roda(env, 'delete from testes where id = ? and not exists (select 1 from res_teste where teste = ?)', Number(b.id), Number(b.id));
  else if (nome.length < 3 || !tipo) return erro(req, 'teste-incompleto');
  else await roda(env, 'insert into testes (mes, nome, descricao, tipo, criado) values (?,?,?,?,?)', mes, nome, txt(b.descricao, 400), tipo, Date.now());
  return admin(req, env);
}
async function adminEvento(req, env) {
  const b = await corpo(req);
  const e = await um(env, 'select * from eventos where id = ?', Number(b.id));
  if (!e) return erro(req, 'evento');
  if (b.status === 'no_ar') { const j = janelaEvento(e.semanas, e.data); await roda(env, `update eventos set status = 'no_ar', inicio = ?, fim = ? where id = ?`, j.inicio, j.fim, e.id); }
  else if (b.status === 'recusado' || b.status === 'tirar') await roda(env, `update eventos set status = 'recusado' where id = ?`, e.id);
  else return erro(req, 'status');
  return admin(req, env);
}

/* ---------- roteador ---------- */
export default {
  async fetch(req, env0, ctx) {
    const env = Object.create(env0); env.ctx = ctx;
    const url = new URL(req.url), p = url.pathname, m = req.method;
    if (m === 'OPTIONS') return new Response(null, { headers: cors(req) });
    try {
      if (p.startsWith('/i/') && m === 'GET') {
        const r = await env.IMGS.getWithMetadata(p.slice(3), 'arrayBuffer');
        return r.value ? new Response(r.value, { headers: { 'content-type': r.metadata?.tipo || 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable', 'access-control-allow-origin': '*' } }) : new Response('', { status: 404 });
      }
      if (p === '/api/entrar' && m === 'POST') return entrar(req, env);
      if (p === '/api/confirmar' && m === 'POST') return confirmar(req, env);
      if (p === '/api/eventos' && m === 'GET') return eventos(req, env);
      const u = await usuario(req, env);
      if (!u) return erro(req, 'login', 401);
      if (p === '/api/eu') return eu(req, env, u);
      if (p === '/api/sair' && m === 'POST') { await roda(env, 'delete from sessoes where usuario = ?', u.id); return json(req, { ok: true }); }
      if (p === '/api/perfil' && m === 'POST') return perfil(req, env, u);
      if (p === '/api/eventos' && m === 'POST') return pedeEvento(req, env, u);
      if (p === '/api/imagem' && m === 'POST') return imagem(req, env, url);
      if (p === '/api/conta/excluir' && m === 'POST') return excluiConta(req, env, u);
      if (p === '/api/avisos' && m === 'POST') return inscreve(req, env, u);
      if (p === '/api/avisos/sair' && m === 'POST') { await roda(env, 'delete from avisos_push where endpoint = ? and usuario = ?', String((await corpo(req)).endpoint || ''), u.id); return json(req, { ok: true }); }
      if (p.startsWith('/api/admin')) {
        if (!admins(env).includes(u.email)) return erro(req, 'sem-permissao', 403);
        if (p === '/api/admin') return admin(req, env);
        if (m === 'POST' && p === '/api/admin/box') return adminBox(req, env);
        if (m === 'POST' && p === '/api/admin/teste') return adminTeste(req, env);
        if (m === 'POST' && p === '/api/admin/evento') return adminEvento(req, env);
        if (m === 'POST' && p === '/api/admin/demo') { await recriaDemo(env, admins(env)); return admin(req, env); }
      }
      if (!u.box) return erro(req, 'sem-box', 403);
      if (p === '/api/treino' && m === 'GET') return treino(req, env, u, url);
      if (p === '/api/treino' && m === 'POST') return salvaTreino(req, env, u);
      if (p === '/api/treino/resultado' && m === 'POST') return resultadoTreino(req, env, u);
      if (p === '/api/ranking' && m === 'GET') return ranking(req, env, u, url);
      if (p === '/api/ranking/resultado' && m === 'POST') return resultadoTeste(req, env, u);
      if (p === '/api/box/membros') return membros(req, env, u);
      if (p === '/api/stories' && m === 'GET') return stories(req, env, u);
      if (p === '/api/stories' && m === 'POST') return postaStory(req, env, u);
      if (p === '/api/stories/reagir' && m === 'POST') return reageStory(req, env, u);
      if (p === '/api/stories/apagar' && m === 'POST') return apagaStory(req, env, u);
      if (p === '/api/box/papel' && m === 'POST') return papel(req, env, u);
      if (p === '/api/box/remover' && m === 'POST') return remove(req, env, u);
      if (p === '/api/box/codigo' && m === 'POST') return novoCodigo(req, env, u);
      return erro(req, 'nao-achei', 404);
    } catch (e) {
      console.error(e);
      return erro(req, 'interno', 500);
    }
  },
};
