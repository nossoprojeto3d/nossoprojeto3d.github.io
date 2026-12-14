-- Aplicar uma vez: npx wrangler d1 execute hy --remote --file migra-stories.sql
create table if not exists stories (
  id integer primary key, usuario integer not null, box integer not null, imagem text not null,
  treino text not null default '', resultado text not null default '', pos integer, credito text, criado integer not null);
create index if not exists stories_box on stories(box, criado);
create table if not exists story_reacoes (story integer not null, usuario integer not null, emoji text not null, primary key (story, usuario, emoji));
