-- 31/12/2026: números sorteados, publicados para todo mundo. Rodar uma vez em bancos criados antes.
alter table config add column resultado text not null default '';
