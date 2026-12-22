import { createAdminClient } from '@/lib/supabase/admin';
import { verificarEMarcarPago } from '@/lib/mensalidade-pagamento';

export const VALOR_MENSALIDADE = 136.9;
// R$ 136,90 até dez/2026; R$ 154,70 a partir de jan/2027
export function valorDaCompetencia(competencia: string): number {
  return competencia >= '2027-01' ? 154.7 : 136.9;
}
const DIA_VENCIMENTO = 25;
const DIAS_AVISO = 5;
const LIMITE_ASAAS_MS = 1500; // espera máxima pelo Asaas quando a mensalidade ainda não venceu

export type EstadoMensalidade = {
  bloqueado: boolean;
  aviso: boolean;
  diasRestantes: number;
  competencia: string;
  vencimento: string; // AAAA-MM-DD
  valor: number;
};

// Data de hoje no horário de Brasília (AAAA-MM-DD).
// MENSALIDADE_DATA_TESTE só deve existir no .env.local, para simular datas.
function hojeBR(): string {
  return (
    process.env.MENSALIDADE_DATA_TESTE ||
    new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
  );
}

function diasEntre(de: string, ate: string): number {
  const [ay, am, ad] = de.split('-').map(Number);
  const [by, bm, bd] = ate.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

// Se der erro ao consultar o banco, NÃO bloqueia o restaurante (retorna null).
export async function estadoMensalidade(): Promise<EstadoMensalidade | null> {
  try {
    const supabase = createAdminClient();
    const hoje = hojeBR();
    const competencia = hoje.slice(0, 7);
    const vencimento = `${competencia}-${DIA_VENCIMENTO}`;

    const buscar = () =>
      supabase
        .from('mensalidades')
        .select('id, status, competencia, vencimento, valor, asaas_payment_id')
        .or(`status.eq.pendente,competencia.eq.${competencia}`)
        .order('vencimento');

    let { data, error } = await buscar();
    if (error) throw error;

    // garante o registro do mês atual (só grava na primeira abertura do mês)
    if (!data?.some((m) => m.competencia === competencia)) {
      await supabase
        .from('mensalidades')
        .upsert(
          { competencia, vencimento, valor: valorDaCompetencia(competencia) },
          { onConflict: 'competencia', ignoreDuplicates: true }
        );
      ({ data, error } = await buscar());
      if (error) throw error;
    }

    let pendentes = (data || []).filter((m) => m.status === 'pendente');

    // Se já existe cobrança gerada, confere no Asaas se foi paga (o webhook é só reforço)
    // Antes do vencimento a consulta só decide o aviso, então não pode segurar a abertura do painel.
    const pagos = await Promise.all(
      pendentes.map((m) =>
        m.asaas_payment_id
          ? verificarEMarcarPago(m, m.vencimento < hoje ? undefined : LIMITE_ASAAS_MS).catch(() => false)
          : false
      )
    );
    pendentes = pendentes.filter((_, i) => !pagos[i]);

    // qualquer mensalidade pendente já vencida bloqueia
    const vencida = pendentes.find((m) => m.vencimento < hoje);
    if (vencida) {
      return {
        bloqueado: true, aviso: false, diasRestantes: 0,
        competencia: vencida.competencia, vencimento: vencida.vencimento, valor: Number(vencida.valor),
      };
    }

    // mês atual pendente e dentro da janela de aviso
    const atual = pendentes.find((m) => m.competencia === competencia);
    if (atual) {
      const dias = diasEntre(hoje, atual.vencimento);
      return {
        bloqueado: false, aviso: dias <= DIAS_AVISO, diasRestantes: dias,
        competencia: atual.competencia, vencimento: atual.vencimento, valor: Number(atual.valor),
      };
    }

    return null; // tudo pago
  } catch (e) {
    console.error('estadoMensalidade:', e);
    return null;
  }
}