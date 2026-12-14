-- Aplicar uma vez: npx wrangler d1 execute hy --remote --file migra-demo.sql
alter table boxes add column demo integer not null default 0;
alter table testes add column demo integer not null default 0;
alter table eventos add column demo integer not null default 0;
