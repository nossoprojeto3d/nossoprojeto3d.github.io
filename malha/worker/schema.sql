-- Banco D1 "malha". Aplicar: npx wrangler d1 execute malha --remote --file schema.sql
create table if not exists clientes (id integer primary key, email text unique not null, nome text, criado integer not null);
-- código de entrada (hash) e os envios da última hora, para limitar
create table if not exists codigos (email text primary key, hash text, ate integer, tentativas integer not null default 0, envios text not null default '[]',
  antes text, antes_ate integer); -- antes: o código anterior também vale até o prazo dele
create table if not exists sessoes (hash text primary key, cliente integer not null, ate integer not null);
-- preços em centavos; preco 0 = grátis; preco_comercial nulo = sem licença comercial
create table if not exists modelos (
  id text primary key, nome text not null, descricao text not null default '', preco integer not null default 0, preco_comercial integer,
  fotos text not null default '[]', cores text not null default '[]', ficha text not null default '{}',
  drive text, arquivo text, tamanho integer, conteudo text not null default '[]',
  publicado integer not null default 0, ordem integer not null default 0, criado integer not null, atualizado integer not null,
  excluido integer not null default 0);
-- status: pendente | pago | expirado | cancelado | devolvido
create table if not exists pedidos (
  id text primary key, cliente integer not null, modelo text not null, licenca text not null, valor integer not null,
  mp text, status text not null, qr text, qr64 text, expira integer, criado integer not null, pago integer, aceite integer, aparelho text);
create index if not exists pedidos_cliente on pedidos(cliente);
create index if not exists pedidos_status on pedidos(status);
create table if not exists downloads (id text primary key, pedido text not null, criado integer not null, usado integer);
create index if not exists downloads_pedido on downloads(pedido);
-- saúde: drive (download), brevo (e-mail), mp (Pix)
create table if not exists saude (id integer primary key, quando integer not null, tipo text not null, ok integer not null, ms integer, detalhe text);
create table if not exists emails (dia text primary key, qtd integer not null);
-- avisos para o robô do WhatsApp (busca em /api/avisos)
create table if not exists ajustes (chave text primary key, valor text not null);
create table if not exists avisos (id integer primary key, criado integer not null, texto text not null, enviado integer);
-- limites por IP e por dia (login), contados no próprio D1
create table if not exists limites (chave text primary key, n integer not null, ate integer not null);
create index if not exists pedidos_mp on pedidos(mp);

-- contagem de uso (sem dado pessoal): quantas vezes cada evento aconteceu por dia, modelo e origem
create table if not exists metricas (dia text not null, modelo text not null, evento text not null, origem text not null, aparelho text not null default '', n integer not null, primary key (dia, modelo, evento, origem, aparelho)) without rowid;
create index if not exists pedidos_modelo on pedidos(modelo, status);

-- cupons em porcentagem; ate e limite nulos = sem prazo e sem limite
create table if not exists cupons (codigo text primary key, pct integer not null, ate integer, limite integer, ativo integer not null default 1, criado integer not null);
-- uso do cupom: vale quando o pedido está pago ou enquanto o Pix dele ainda pode ser pago (ate)
create table if not exists cupom_usos (pedido text primary key, cupom text not null, cliente integer not null, ate integer not null);
create index if not exists cupom_usos_cupom on cupom_usos(cupom);
-- "Quem imprimiu": um por cliente e modelo; só aparece na loja com status 'aprovado'
create table if not exists comentarios (id text primary key, modelo text not null, cliente integer not null, nome text not null, texto text not null, foto text, status text not null default 'esperando', criado integer not null);
create unique index if not exists comentarios_um on comentarios(modelo, cliente);
create index if not exists comentarios_status on comentarios(status);
-- e-mail de lançamento: a fila sai aos poucos no cron; sem_aviso = quem saiu da lista
create table if not exists sem_aviso (cliente integer primary key, quando integer not null);
create table if not exists lancamentos (id text primary key, modelos text not null, assunto text not null, criado integer not null);
create table if not exists lancamento_fila (lancamento text not null, cliente integer not null, enviado integer, falhas integer not null default 0, primary key (lancamento, cliente)) without rowid;
create index if not exists fila_pendente on lancamento_fila(lancamento) where enviado is null;
