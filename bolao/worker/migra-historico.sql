-- 25/12/2026: nenhum número se perde. Cada jogo criado, trocado ou apagado deixa uma linha aqui, com os números daquele momento.
create table if not exists historico (id integer primary key autoincrement, quando text not null default (datetime('now', '-3 hours')), acao text not null,
  jogo integer not null, dono text, nome text not null, numeros text not null, pago integer not null, registrado integer not null);
insert into historico (acao, jogo, dono, nome, numeros, pago, registrado) select 'inicio', id, dono, nome, numeros, pago, registrado from jogos;
create trigger if not exists jogos_criou after insert on jogos begin
  insert into historico (acao, jogo, dono, nome, numeros, pago, registrado) values ('criou', new.id, new.dono, new.nome, new.numeros, new.pago, new.registrado); end;
create trigger if not exists jogos_mudou after update on jogos when old.nome <> new.nome or old.numeros <> new.numeros or old.pago <> new.pago or old.registrado <> new.registrado begin
  insert into historico (acao, jogo, dono, nome, numeros, pago, registrado) values ('mudou', new.id, new.dono, new.nome, new.numeros, new.pago, new.registrado); end;
create trigger if not exists jogos_apagou after delete on jogos begin
  insert into historico (acao, jogo, dono, nome, numeros, pago, registrado) values ('apagou', old.id, old.dono, old.nome, old.numeros, old.pago, old.registrado); end;
