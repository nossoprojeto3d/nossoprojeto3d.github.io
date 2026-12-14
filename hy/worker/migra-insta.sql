-- Aplicar uma vez: npx wrangler d1 execute hy --remote --file migra-insta.sql
-- Instagram opcional do atleta; só aparece nos stories se insta_publico = 1
alter table usuarios add column insta text;
alter table usuarios add column insta_publico integer not null default 0;
