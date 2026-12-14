-- Aplicar uma vez: npx wrangler d1 execute hy --remote --file migra-limite.sql
-- pedidos de código de login por IP e por hora (protege o limite diário de e-mails)
create table if not exists limite_ip (ip text not null, hora integer not null, n integer not null default 0, primary key (ip, hora));
