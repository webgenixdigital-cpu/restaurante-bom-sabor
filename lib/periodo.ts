// Períodos do filtro de pedidos do admin (datas AAAA-MM-DD no horário de Brasília).

export type Periodo = { inicio: string; fim: string }; // as duas datas são incluídas

const paraUTC = (dia: string) => {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

export function somarDias(dia: string, dias: number): string {
  const d = paraUTC(dia);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

// Semana de segunda a domingo que contém o dia
export function semanaDe(dia: string): Periodo {
  const desdeSegunda = (paraUTC(dia).getUTCDay() + 6) % 7;
  const inicio = somarDias(dia, -desdeSegunda);
  return { inicio, fim: somarDias(inicio, 6) };
}

// mes = AAAA-MM
export function mesDe(mes: string): Periodo {
  const [y, m] = mes.split('-').map(Number);
  return { inicio: `${mes}-01`, fim: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

// Limites para created_at: >= de e < ate. Brasília é UTC-3 o ano todo (sem horário de verão desde 2019).
export function limitesPeriodo({ inicio, fim }: Periodo) {
  return { de: `${inicio}T00:00:00-03:00`, ate: `${somarDias(fim, 1)}T00:00:00-03:00` };
}
