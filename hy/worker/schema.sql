-- Banco D1 "hy". Aplicar: npx wrangler d1 execute hy --remote --file schema.sql  (local: --local)
-- boxes: código de convite que o aluno digita; dono_email vira "dono" ao entrar
create table if not exists boxes (
  id integer primary key, nome text not null, cidade text not null, regiao text not null, estado text not null,
  codigo text unique not null, dono_email text, ativo integer not null default 1, demo integer not null default 0, criado integer not null);
-- papel: aluno | coach | dono. sexo: M | F. categoria: open | pro
create table if not exists usuarios (
  id integer primary key, email text unique not null, nome text, sexo text, categoria text not null default 'open',
  box integer, papel text not null default 'aluno', criado integer not null, insta text, insta_publico integer not null default 0);
create table if not exists codigos (email text primary key, hash text, ate integer, tentativas integer not null default 0, envios text not null default '[]');
create table if not exists sessoes (hash text primary key, usuario integer not null, ate integer not null);
-- treino do dia: um por box por data. tipo: tempo | carga | livre (sem resultado)
create table if not exists treinos (
  id integer primary key, box integer not null, data text not null, titulo text not null default '', texto text not null,
  tipo text not null default 'livre', complementar text not null default '', autor integer, atualizado integer not null,
  unique (box, data));
-- valor: segundos (tempo) ou kg (carga)
create table if not exists res_treino (treino integer not null, usuario integer not null, valor real not null, criado integer not null, primary key (treino, usuario));
-- testes fixos do mês, iguais para todos. tipo: tempo | carga | reps
create table if not exists testes (id integer primary key, mes text not null, nome text not null, descricao text not null default '', tipo text not null, demo integer not null default 0, criado integer not null);
create table if not exists res_teste (
  teste integer not null, usuario integer not null, valor real not null, video text, criado integer not null, primary key (teste, usuario));
-- eventos: pendente → no_ar (inicio/fim) ou recusado. valor em centavos (0 = grátis). imagem na KV IMGS
create table if not exists eventos (
  id integer primary key, autor integer not null, titulo text not null, data text not null, cidade text not null, estado text not null,
  valor integer not null default 0, link text not null default '', descricao text not null default '', contato text not null,
  imagem text, semanas integer not null default 1, status text not null default 'pendente', inicio text, fim text, demo integer not null default 0, criado integer not null);
create table if not exists emails (dia text primary key, qtd integer not null);
-- 14/12/2026: coluna demo (mundo de demonstração); bancos criados antes rodam migra-demo.sql
-- stories de 24 h do box (resultado do treino do dia vai junto); a imagem some do KV em 48 h
create table if not exists stories (
  id integer primary key, usuario integer not null, box integer not null, imagem text not null,
  treino text not null default '', resultado text not null default '', pos integer, credito text, criado integer not null);
create index if not exists stories_box on stories(box, criado);
create table if not exists story_reacoes (story integer not null, usuario integer not null, emoji text not null, primary key (story, usuario, emoji));
create table if not exists avisos_push (endpoint text primary key, usuario integer not null, p256dh text not null, auth text not null, criado integer not null);
create index if not exists avisos_push_usuario on avisos_push (usuario);
create table if not exists limite_ip (ip text not null, hora integer not null, n integer not null default 0, primary key (ip, hora));
