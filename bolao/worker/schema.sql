-- Banco D1 "bolao". Aplicar: npx wrangler d1 execute bolao --remote --file schema.sql  (local: --local)
-- dono: sha256 do código guardado no aparelho de quem jogou (null = lançado pelo organizador). chave: nome normalizado, não repete
create table if not exists jogos (
  id integer primary key, dono text unique, nome text not null, chave text unique not null, numeros text not null,
  pago integer not null default 0, criado integer not null);
-- uma linha só. cota em centavos; fecha em milissegundos (30/12/2026 às 20h de Brasília)
create table if not exists config (id integer primary key check (id = 1), cota integer not null default 0, pix text not null default '', fecha integer not null);
insert or ignore into config (id, fecha) values (1, 1798671600000);
create table if not exists limite_ip (ip text not null, hora integer not null, n integer not null default 0, primary key (ip, hora));
