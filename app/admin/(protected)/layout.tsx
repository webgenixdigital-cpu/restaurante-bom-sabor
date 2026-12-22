import { redirect } from 'next/navigation';
import logo from '@/assets/logo.webp';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import LogoutButton from '@/components/LogoutButton';
import { estadoMensalidade } from '@/lib/mensalidade'; // NOVO
import TelaBloqueio from '@/components/TelaBloqueio'; // NOVO
import AvisoMensalidade from '@/components/AvisoMensalidade'; // NOVO

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  // As duas consultas não dependem uma da outra: rodam juntas para abrir mais rápido
  const [{ data: { user } }, mensalidade] = await Promise.all([
    supabase.auth.getUser(),
    estadoMensalidade(),
  ]);

  if (!user) redirect('/admin/login');

  // NOVO: bloqueio e aviso da mensalidade
  if (mensalidade?.bloqueado) return <TelaBloqueio mensalidade={mensalidade} />;

  return (
    <div className="min-h-screen bg-cream">
      <header className="no-print bg-ink text-white px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <span className="font-bold flex items-center gap-2 text-sm sm:text-base">
          <img
            src={logo.src}
            alt="Cantina Bom Sabor"
            width={28}
            height={28}
            className="w-7 h-7 rounded-full object-cover ring-1 ring-white/20 flex-shrink-0"
          />
          <span className="truncate">Cantina Bom Sabor — Admin</span>
        </span>
        <nav className="flex flex-wrap gap-2 sm:gap-3 text-xs sm:text-sm items-center">
          <Link
            href="/admin/pedidos"
            className="bg-white/10 hover:bg-white/20 font-semibold px-2.5 sm:px-3 py-1.5 rounded-lg transition"
          >
            Pedidos
          </Link>
          <Link
            href="/admin/estoque"
            className="bg-white/10 hover:bg-white/20 font-semibold px-2.5 sm:px-3 py-1.5 rounded-lg transition"
          >
            Cardápio do dia
          </Link>
          <Link
            href="/admin/cardapio"
            className="bg-white/10 hover:bg-white/20 font-semibold px-2.5 sm:px-3 py-1.5 rounded-lg transition"
          >
            Gerenciar cardápio
          </Link>
          <a
            href="https://portal.ifood.com.br/"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-red-600 hover:bg-red-500 text-white font-bold px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center gap-1.5"
          >
            🛵 iFood
          </a>
          <span className="hidden sm:block w-px h-6 bg-white/15" />
          <LogoutButton />
        </nav>
      </header>
      <main className="p-3 sm:p-5 print:p-0">
        {mensalidade?.aviso && <AvisoMensalidade mensalidade={mensalidade} />} {/* NOVO */}
        {children}
      </main>
    </div>
  );
}