import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

// Sempre lido do banco: o que o restaurante liga ou desliga no admin vale na hora
export const dynamic = 'force-dynamic';

const CAMPOS_ITEM = 'id, categoria_id, nome, emoji, preco, ativo_cadastro, ordem, vegetariano';

// Tudo o que o cardápio público precisa, em uma única chamada
export async function GET() {
  const supabase = createAdminClient();
  const hoje = new Date().toISOString().slice(0, 10);

  const [tamanhos, itens, categorias, bairros] = await Promise.all([
    supabase
      .from('itens_estoque')
      .select(CAMPOS_ITEM)
      .eq('ativo_cadastro', true)
      .eq('categoria_id', 'tamanho')
      .order('ordem'),
    supabase
      .from('itens_estoque')
      .select(`${CAMPOS_ITEM}, disponibilidade_dia!inner(disponivel, data)`)
      .eq('ativo_cadastro', true)
      .neq('categoria_id', 'tamanho')
      .eq('disponibilidade_dia.data', hoje)
      .eq('disponibilidade_dia.disponivel', true),
    supabase
      .from('categorias')
      .select('id, nome, ordem, contexto, tem_preco')
      .eq('ativo', true)
      .order('ordem'),
    supabase
      .from('bairros')
      .select('id, nome, tipo, taxa, a_partir_de, gratis_dias_uteis')
      .eq('ativo', true)
      .order('nome'),
  ]);

  const erro = tamanhos.error || itens.error || categorias.error || bairros.error;
  if (erro) {
    console.error('cardapio:', erro.message);
    return NextResponse.json({ error: 'Erro ao carregar o cardápio' }, { status: 500 });
  }

  return NextResponse.json({
    tamanhos: tamanhos.data,
    itens: (itens.data || []).map(({ disponibilidade_dia, ...item }) => item),
    categorias: categorias.data,
    bairros: bairros.data,
  });
}
