-- cupons em porcentagem; ate e limite nulos = sem prazo e sem limite
create table if not exists cupons (codigo text primary key, pct integer not null, ate integer, limite integer, ativo integer not null default 1, criado integer not null);
-- uso do cupom: vale quando o pedido está pago ou enquanto o Pix dele ainda pode ser pago (ate)
create table if not exists cupom_usos (pedido text primary key, cupom text not null, cliente integer not null, ate integer not null);
create index if not exists cupom_usos_cupom on cupom_usos(cupom);
-- "Quem imprimiu": um por cliente e modelo; só aparece na loja com status 'aprovado'
create table if not exists comentarios (id text primary key, modelo text not null, cliente integer not null, nome text not null, texto text not null, foto text, status text not null default 'esperando', criado integer not null);
create unique index if not exists comentarios_um on comentarios(modelo, cliente);
create index if not exists comentarios_status on comentarios(status);
-- e-mail de lançamento: a fila sai aos poucos no cron; sem_aviso = quem saiu da lista
create table if not exists sem_aviso (cliente integer primary key, quando integer not null);
create table if not exists lancamentos (id text primary key, modelos text not null, assunto text not null, criado integer not null);
create table if not exists lancamento_fila (lancamento text not null, cliente integer not null, enviado integer, falhas integer not null default 0, primary key (lancamento, cliente)) without rowid;
create index if not exists fila_pendente on lancamento_fila(lancamento) where enviado is null;
