-- Mensagem original do grupo de origem na linha do tempo (5/12/2026). Migração achadinhos_espelho_original.
-- A função achadinhos_robo passou a gravar o campo 'original' na ação 'eventos' (mesmo corpo de envios.sql, com original).
alter table public.achadinhos_espelho add column original text;
