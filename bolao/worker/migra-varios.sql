-- 25/12/2026: vários jogos por pessoa. Só para banco criado antes (tira o unique de dono e chave)
create table jogos_novo (
  id integer primary key autoincrement, dono text, ref text unique, nome text not null, chave text not null, numeros text not null,
  pago integer not null default 0, criado integer not null);
insert into jogos_novo (id, dono, nome, chave, numeros, pago, criado) select id, dono, nome, chave, numeros, pago, criado from jogos;
drop table jogos;
alter table jogos_novo rename to jogos;
create index jogos_dono on jogos (dono);
