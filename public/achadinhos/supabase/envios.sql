-- Envio pelo robô do Mac (5/12/2026). Migração achadinhos_envios.
-- Um número só: o robô do espelho (achadinhos-robo-local/espelho) é o único aparelho conectado do chip.
-- O Clonar oferta / Nova oferta grava aqui um post por grupo; o robô pega (ação 'envios'), manda e devolve ('envio_fim').
-- Remover: drop table public.achadinhos_envios; e voltar a função achadinhos_robo de espelho.sql.

create table public.achadinhos_envios (
  id             uuid primary key default gen_random_uuid(),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  quem           text,
  jid            text not null check (jid ~ '^[0-9-]+@g\.us$'),
  mensagens      jsonb not null,
  situacao       text not null default 'pendente' check (situacao in ('pendente', 'enviando', 'feito', 'erro')),
  erro           text
);
create index achadinhos_envios_pendente_idx on public.achadinhos_envios (criado_em) where situacao = 'pendente';
alter table public.achadinhos_envios enable row level security;
create policy achadinhos_envios_ler on public.achadinhos_envios
  for select to authenticated using ((select achadinhos_privado.is_membro()));
create policy achadinhos_envios_criar on public.achadinhos_envios
  for insert to authenticated with check ((select achadinhos_privado.is_membro()) and situacao = 'pendente');

create or replace function public.achadinhos_robo(chave text, acao text, dados jsonb default '{}'::jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
#variable_conflict use_variable
declare r jsonb;
begin
  if chave is null or not exists (select 1 from achadinhos_privado.robo_chave
       where hash = encode(sha256(convert_to(chave, 'UTF8')), 'hex')) then
    raise exception 'chave do robô inválida' using errcode = '28000';
  end if;
  if acao = 'valido' then
    return 'true'::jsonb;
  elsif acao = 'ler' then
    select coalesce(jsonb_object_agg(a.chave, a.valor), '{}'::jsonb) into r
      from public.achadinhos_ajustes a where a.chave in ('espelho', 'espelho_pedido');
    return r;
  elsif acao = 'estado' then
    insert into public.achadinhos_ajustes (chave, valor, quem, atualizado_em)
      values ('espelho_estado', dados, 'robô', now())
      on conflict on constraint achadinhos_ajustes_pkey do update set valor = excluded.valor, quem = excluded.quem, atualizado_em = now();
    return 'true'::jsonb;
  elsif acao = 'eventos' then
    insert into public.achadinhos_espelho as e (id, criado_em, atualizado_em, fila, origem, tipo, situacao, motivo, titulo, preco, texto, foto, sai_em, enviado_em)
      select x.id, coalesce(x.criado_em, now()), now(), x.fila, x.origem, x.tipo, x.situacao, x.motivo, x.titulo, x.preco,
             left(x.texto, 4000), x.foto, x.sai_em, x.enviado_em
        from jsonb_to_recordset(dados) as x(id text, criado_em timestamptz, fila text, origem text, tipo text, situacao text, motivo text,
             titulo text, preco text, texto text, foto text, sai_em timestamptz, enviado_em timestamptz)
      on conflict (id) do update set atualizado_em = now(), situacao = excluded.situacao, motivo = excluded.motivo,
             titulo = excluded.titulo, preco = excluded.preco, texto = excluded.texto, foto = excluded.foto,
             sai_em = excluded.sai_em, enviado_em = excluded.enviado_em;
    delete from public.achadinhos_espelho where criado_em < now() - interval '7 days';
    return 'true'::jsonb;
  elsif acao = 'envios' then
    -- pega os posts pendentes (no máximo 3 por vez); pendente com mais de 3 min já perdeu a vez (a tela desistiu)
    update public.achadinhos_envios set situacao = 'erro', erro = 'o robô do Mac demorou para pegar o envio', atualizado_em = now()
      where situacao = 'pendente' and criado_em < now() - interval '3 minutes';
    delete from public.achadinhos_envios where criado_em < now() - interval '2 days';
    with p as (
      select v.id from public.achadinhos_envios v where v.situacao = 'pendente' order by v.criado_em limit 3 for update skip locked
    ), u as (
      update public.achadinhos_envios v set situacao = 'enviando', atualizado_em = now() from p where v.id = p.id
      returning v.id, v.jid, v.mensagens, v.criado_em
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'jid', u.jid, 'mensagens', u.mensagens) order by u.criado_em), '[]'::jsonb) into r from u;
    return r;
  elsif acao = 'envio_fim' then
    update public.achadinhos_envios set situacao = case when dados->>'erro' is null then 'feito' else 'erro' end,
           erro = dados->>'erro', mensagens = '[]'::jsonb, atualizado_em = now()
      where id = (dados->>'id')::uuid;
    return 'true'::jsonb;
  end if;
  raise exception 'ação desconhecida';
end $$;
revoke all on function public.achadinhos_robo(text, text, jsonb) from public;
grant execute on function public.achadinhos_robo(text, text, jsonb) to anon, authenticated;
