-- 26/12/2026: aparelho (web, android, ios) nas contagens e no pedido; o que veio antes fica vazio
alter table pedidos add column aparelho text;
create table metricas_nova (dia text not null, modelo text not null, evento text not null, origem text not null, aparelho text not null default '', n integer not null, primary key (dia, modelo, evento, origem, aparelho)) without rowid;
insert into metricas_nova (dia, modelo, evento, origem, n) select dia, modelo, evento, origem, n from metricas;
alter table metricas rename to metricas_antes_aparelho;
alter table metricas_nova rename to metricas;
