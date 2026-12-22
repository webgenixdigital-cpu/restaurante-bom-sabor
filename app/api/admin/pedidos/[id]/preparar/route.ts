// POST /api/admin/pedidos/:id/preparar — passa o pedido de "novo" para "preparando"
// e avisa o cliente no WhatsApp. A falha do aviso nunca impede o preparo.
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { usuarioAdmin } from '@/lib/supabase/usuario-admin';
import { enviarWhatsApp, textoPreparando } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  if (!(await usuarioAdmin())) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  // Só quem de fato tira o pedido de "novo" envia: dois cliques (ou dois aparelhos)
  // ao mesmo tempo não mandam a mensagem duas vezes.
  const { data: pedido, error } = await createAdminClient()
    .from('pedidos')
    .update({ status: 'preparando' })
    .eq('id', params.id)
    .eq('status', 'novo')
    .select('codigo, nome_cliente, telefone')
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!pedido) return NextResponse.json({ aviso: 'ja_iniciado' });
  if (!pedido.telefone) return NextResponse.json({ aviso: 'sem_telefone' });

  return NextResponse.json({ aviso: await enviarWhatsApp(pedido.telefone, textoPreparando(pedido)) });
}
