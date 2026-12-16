-- Aplicada em 15/12/2026. Tamanho do banco em bytes, para o alerta de limite grátis da Malha (malha/worker/src/alertas.mjs; 500 MB no plano grátis).
-- Só devolve o número, nenhum dado. Remover: drop function public.uso_banco();
create or replace function public.uso_banco() returns bigint language sql stable security definer set search_path = '' as $$ select pg_database_size(current_database()) $$;
revoke all on function public.uso_banco() from public;
grant execute on function public.uso_banco() to anon, authenticated;
