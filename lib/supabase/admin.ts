import { createClient as createSupabaseClient } from '@supabase/supabase-js';

// ATENÇÃO: use este cliente SOMENTE em código que roda no servidor
// (Route Handlers, Server Actions). A service role key ignora RLS —
// nunca importe este arquivo em um Client Component ('use client').
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { persistSession: false },
      // O Next 14 guarda em cache as consultas feitas no servidor, mesmo com force-dynamic na rota.
      // Sem isto, o cardápio lido antes de o restaurante ligar os itens fica vazio o dia todo.
      global: { fetch: (url, init) => fetch(url, { ...init, cache: 'no-store' }) },
    }
  );
}