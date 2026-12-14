-- Aplicar uma vez: npx wrangler d1 execute hy --remote --file migra-avisos.sql
-- inscrições de aviso no celular (Web Push), uma por aparelho
create table if not exists avisos_push (endpoint text primary key, usuario integer not null, p256dh text not null, auth text not null, criado integer not null);
create index if not exists avisos_push_usuario on avisos_push (usuario);
