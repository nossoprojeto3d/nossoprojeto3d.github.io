-- 25/12/2026: modo registrar e comprovantes. Rodar uma vez em bancos criados antes.
alter table jogos add column registrado integer not null default 0;
alter table config add column publicado integer not null default 0;
create table if not exists comprovantes (id text primary key, criado integer not null);
