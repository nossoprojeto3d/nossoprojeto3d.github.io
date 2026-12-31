-- Banco D1 "bolao". Aplicar: npx wrangler d1 execute bolao --remote --file schema.sql  (local: --local)
-- Depois rode também migra-historico.sql (histórico dos jogos e gatilhos)
-- uma linha por jogo; a pessoa pode ter vários. dono: sha256 do código guardado no aparelho (null = lançado pelo organizador).
-- chave: nome normalizado, não repete entre donos diferentes. ref: código do envio, para reenvio não duplicar o jogo
create table if not exists jogos (
  id integer primary key autoincrement, dono text, ref text unique, nome text not null, chave text not null, numeros text not null,
  pago integer not null default 0, criado integer not null, registrado integer not null default 0);
create index if not exists jogos_dono on jogos (dono);
-- uma linha só. resultado: os 6 números sorteados, em JSON (vazio = ainda não saiu). cota em centavos; fecha em milissegundos (31/12/2026 às 12h de Brasília)
create table if not exists config (id integer primary key check (id = 1), cota integer not null default 0, pix text not null default '', fecha integer not null, publicado integer not null default 0, resultado text not null default '');
insert or ignore into config (id, fecha) values (1, 1798729200000);
-- registrado: aposta já feita na Caixa. comprovantes: a foto fica no KV FOTOS, com o mesmo id
create table if not exists comprovantes (id text primary key, criado integer not null);
create table if not exists limite_ip (ip text not null, hora integer not null, n integer not null default 0, primary key (ip, hora));
