-- Espelho de grupos do Nossos Achadinhos (5/12/2026). Migração achadinhos_espelho.
-- O robô (achadinhos-robo-local/espelho) não tem login: fala só pela função achadinhos_robo, com uma chave
-- gerada no computador dele. Aqui fica só o sha256 da chave (achadinhos_privado.robo_chave).
-- Configuração: achadinhos_ajustes, chaves 'espelho' (filas e modo), 'espelho_pedido' (QR/sair) e 'espelho_estado' (o robô escreve).
-- Remover: drop function public.achadinhos_robo(text, text, jsonb); drop table public.achadinhos_espelho;
--          drop table achadinhos_privado.robo_chave; delete from achadinhos_ajustes where chave like 'espelho%';

create table public.achadinhos_espelho (
  id             text primary key,             -- id da mensagem de origem + fila
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  fila           text,
  origem         text,                          -- nome do grupo de origem
  tipo           text,                          -- oferta | cupom
  situacao       text not null check (situacao in ('fila', 'aprovar', 'enviando', 'enviada', 'simulada', 'bloqueada', 'descartada', 'erro')),
  motivo         text,
  titulo         text,
  preco          text,
  texto          text,
  foto           text,
  sai_em         timestamptz,
  enviado_em     timestamptz
);
create index achadinhos_espelho_criado_idx on public.achadinhos_espelho (criado_em desc);
alter table public.achadinhos_espelho enable row level security;
create policy achadinhos_espelho_ler on public.achadinhos_espelho
  for select to authenticated using ((select achadinhos_privado.is_membro()));

create table achadinhos_privado.robo_chave (hash text primary key);
alter table achadinhos_privado.robo_chave enable row level security;

create function public.achadinhos_robo(chave text, acao text, dados jsonb default '{}'::jsonb) returns jsonb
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
  end if;
  raise exception 'ação desconhecida';
end $$;
revoke all on function public.achadinhos_robo(text, text, jsonb) from public;
grant execute on function public.achadinhos_robo(text, text, jsonb) to anon, authenticated;
