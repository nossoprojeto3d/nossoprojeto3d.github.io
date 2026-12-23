-- contagem de uso (sem dado pessoal): quantas vezes cada evento aconteceu por dia, modelo e origem
create table if not exists metricas (dia text not null, modelo text not null, evento text not null, origem text not null, n integer not null, primary key (dia, modelo, evento, origem)) without rowid;
create index if not exists pedidos_modelo on pedidos(modelo, status);
