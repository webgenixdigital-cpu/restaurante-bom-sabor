-- Índices para a lista de pedidos por data e para abrir os detalhes de cada pedido.
-- Só acrescentam índices: não alteram nem apagam dados.
create index if not exists idx_pedidos_created_at on public.pedidos (created_at desc);
create index if not exists idx_pedido_marmitas_pedido on public.pedido_marmitas (pedido_id);
create index if not exists idx_pedido_itens_avulsos_pedido on public.pedido_itens_avulsos (pedido_id);
create index if not exists idx_marmita_guarnicoes_marmita on public.pedido_marmita_guarnicoes (pedido_marmita_id);
create index if not exists idx_marmita_massas_marmita on public.pedido_marmita_massas (pedido_marmita_id);
create index if not exists idx_marmita_extra_carnes_marmita on public.pedido_marmita_extra_carnes (pedido_marmita_id);
