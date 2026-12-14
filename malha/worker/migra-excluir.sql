-- Aplicar uma vez: npx wrangler d1 execute malha --remote --file migra-excluir.sql
-- modelo excluído que já teve pedido: some da loja e do painel, mas quem comprou continua baixando
alter table modelos add column excluido integer not null default 0;
