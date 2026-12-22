'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import type { Pedido } from '@/lib/types';
import { limitesPeriodo, mesDe, semanaDe, type Periodo } from '@/lib/periodo';

type TipoFiltro = 'hoje' | 'data' | 'semana' | 'mes';
const TIPOS: [TipoFiltro, string][] = [['hoje', 'Hoje'], ['data', 'Data'], ['semana', 'Semana'], ['mes', 'Mês']];
const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const PRIMEIRO_ANO = 2026; // ano em que o sistema começou a receber pedidos
const LOTE = 1000; // máximo de linhas que o Supabase devolve por consulta

const STATUS_LABEL: Record<Pedido['status'], string> = {
  novo: 'Novo', preparando: 'Preparando', pronto: 'Pronto', entregue: 'Entregue', cancelado: 'Cancelado',
};
const STATUS_COR: Record<Pedido['status'], string> = {
  novo: 'bg-orange text-white', preparando: 'bg-amber-500 text-white',
  pronto: 'bg-green text-white', entregue: 'bg-ink/20 text-ink/60', cancelado: 'bg-red-500 text-white',
};

// Dia no horário de Brasília (AAAA-MM-DD), independente do fuso do aparelho
function diaBR(data: Date) {
  return data.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}
function formatarDia(diaIso: string) {
  const [ano, mes, dia] = diaIso.split('-');
  return `${dia}/${mes}/${ano}`;
}
function totalComTaxa(p: Pedido) {
  return Number(p.total) + (p.modo === 'entrega' ? Number(p.taxa_entrega || 0) : 0);
}
const AVISO_CLIENTE: Record<string, { texto: string; ok?: boolean }> = {
  enviando: { texto: 'Avisando o cliente no WhatsApp…', ok: true },
  enviado: { texto: '✓ Cliente avisado no WhatsApp', ok: true },
  ja_iniciado: { texto: 'Este pedido já tinha saído de "Novo". Nenhuma mensagem foi enviada agora.', ok: true },
  sem_telefone: { texto: 'Pedido sem telefone: o cliente não foi avisado.' },
  numero_invalido: { texto: 'Este telefone não tem WhatsApp: o cliente não foi avisado.' },
  nao_configurado: { texto: 'Cliente não avisado: o WhatsApp automático ainda não foi configurado.' },
  desconectado: { texto: 'Cliente não avisado: o WhatsApp do restaurante está desconectado.' },
  incerto: { texto: 'O WhatsApp não respondeu a tempo. Confira na conversa se o aviso chegou.' },
  falhou: { texto: 'Não foi possível avisar o cliente no WhatsApp.' },
  erro_status: { texto: 'Não foi possível iniciar o preparo. Tente de novo.' },
};
function formatarTelefone(t: string) {
  const d = t.replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t;
}

export default function PedidosPage() {
  const supabase = useMemo(() => createClient(), []);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  // busca = null mostra sempre os pedidos de hoje; os outros períodos só são buscados pelo filtro
  const [busca, setBusca] = useState<{ tipo: TipoFiltro; periodo: Periodo } | null>(null);
  const [tipoFiltro, setTipoFiltro] = useState<TipoFiltro>('hoje');
  const [diaFiltro, setDiaFiltro] = useState('');
  const [mesFiltro, setMesFiltro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const ultimaBusca = useRef(0);
  const [expandido, setExpandido] = useState<Record<string, boolean>>({});
  const [detalhes, setDetalhes] = useState<Record<string, any[]>>({});
  const [carregandoDetalhe, setCarregandoDetalhe] = useState<Record<string, boolean>>({});
  const [taxasEditando, setTaxasEditando] = useState<Record<string, string>>({});
  const [avisos, setAvisos] = useState<Record<string, string>>({}); // resultado do aviso ao cliente, por pedido

const [hojeStr, setHojeStr] = useState(() => diaBR(new Date()));
useEffect(() => {
  const t = setInterval(() => setHojeStr(diaBR(new Date())), 60_000);
  return () => clearInterval(t);
}, []);

  const inicio = busca?.periodo.inicio ?? hojeStr;
  const fim = busca?.periodo.fim ?? hojeStr;

  const carregar = useCallback(async () => {
    const numero = ++ultimaBusca.current;
    const { de, ate } = limitesPeriodo({ inicio, fim });
    const lista: Pedido[] = [];
    let falhou = false;
    for (;;) {
      const { data, error } = await supabase
        .from('pedidos')
        .select('*')
        .gte('created_at', de)
        .lt('created_at', ate)
        .order('created_at', { ascending: false })
        .order('id')
        .range(lista.length, lista.length + LOTE - 1);
      // Outra busca começou depois desta: descarta a resposta antiga
      if (numero !== ultimaBusca.current) return;
      if (error) { falhou = true; break; }
      lista.push(...(data || []));
      if (!data || data.length < LOTE) break;
    }
    setErro(falhou);
    if (!falhou) setPedidos(lista);
    setCarregando(false);
  }, [supabase, inicio, fim]);

  useEffect(() => {
    // Trocou o período: não mantém na tela a lista do período anterior
    setPedidos([]);
    setCarregando(true);
    carregar();
    return () => { ultimaBusca.current++; };
  }, [carregar]);

  // Uma única conexão de tempo real; ela sempre recarrega o período que está na tela
  const carregarAtual = useRef(carregar);
  useEffect(() => { carregarAtual.current = carregar; }, [carregar]);
  useEffect(() => {
    const canal = supabase
      .channel('pedidos-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => carregarAtual.current())
      .subscribe();

    return () => { supabase.removeChannel(canal); };
  }, [supabase]);

  // Novo → Preparando passa pelo servidor, que também avisa o cliente no WhatsApp
  async function preparar(id: string) {
    setAvisos((prev) => ({ ...prev, [id]: 'enviando' }));
    let aviso = 'erro_status';
    try {
      const res = await fetch(`/api/admin/pedidos/${id}/preparar`, { method: 'POST' });
      if (res.ok) aviso = (await res.json()).aviso;
    } catch {}
    setAvisos((prev) => ({ ...prev, [id]: aviso }));
    if (aviso !== 'erro_status' && aviso !== 'ja_iniciado') {
      setPedidos((prev) => prev.map((x) => (x.id === id && x.status === 'novo' ? { ...x, status: 'preparando' } : x)));
    }
  }

  function escolherTipo(tipo: TipoFiltro) {
    setTipoFiltro(tipo);
    if (tipo === 'hoje') setBusca(null);
    if (!diaFiltro) setDiaFiltro(hojeStr);
    if (!mesFiltro) setMesFiltro(hojeStr.slice(0, 7));
  }

  function buscar(e: React.FormEvent) {
    e.preventDefault();
    if (tipoFiltro === 'mes') setBusca({ tipo: 'mes', periodo: mesDe(mesFiltro) });
    else if (!diaFiltro) return;
    else if (tipoFiltro === 'semana') setBusca({ tipo: 'semana', periodo: semanaDe(diaFiltro) });
    else setBusca({ tipo: 'data', periodo: { inicio: diaFiltro, fim: diaFiltro } });
  }

  async function mudarStatus(id: string, status: Pedido['status']) {
    const atual = pedidos.find((x) => x.id === id)?.status;
    if (atual === 'novo' && status === 'preparando') return preparar(id);
    await supabase.from('pedidos').update({ status }).eq('id', id);
  }

  async function salvarTaxa(p: Pedido) {
    const bruto = taxasEditando[p.id];
    if (bruto === undefined) return;
    const valor = bruto.trim() === '' ? null : parseFloat(bruto.replace(',', '.'));
    if (valor !== null && (isNaN(valor) || valor < 0)) return;
    setPedidos((prev) => prev.map((x) => (x.id === p.id ? { ...x, taxa_entrega: valor } : x)));
    await supabase.from('pedidos').update({ taxa_entrega: valor }).eq('id', p.id);
    setTaxasEditando((prev) => { const c = { ...prev }; delete c[p.id]; return c; });
  }

  async function alternarExpandir(id: string) {
    const abrindo = !expandido[id];
    setExpandido((prev) => ({ ...prev, [id]: abrindo }));
    if (abrindo && !detalhes[id]) {
      setCarregandoDetalhe((prev) => ({ ...prev, [id]: true }));
      const { data } = await supabase
        .from('pedido_marmitas')
        .select(`
          numero,
          tamanho:tamanho_id ( nome ),
          arroz:arroz_id ( nome ),
          feijao:feijao_id ( nome ),
          salada:salada_id ( nome ),
          carne:carne_id ( nome ),
          extra:extra_id ( nome ),
                    pedido_marmita_guarnicoes ( itens_estoque ( nome ) ),
          pedido_marmita_massas ( itens_estoque ( nome ) ),
          pedido_marmita_extra_carnes ( quantidade, itens_estoque ( nome ) )
        `)
        .eq('pedido_id', id)
        .order('numero');
      setDetalhes((prev) => ({ ...prev, [id]: data || [] }));
      setCarregandoDetalhe((prev) => ({ ...prev, [id]: false }));
    }
  }

  const ehHoje = inicio === hojeStr && fim === hojeStr;
  const descricaoPeriodo = busca?.tipo === 'mes'
    ? `${MESES[Number(inicio.slice(5, 7)) - 1]} de ${inicio.slice(0, 4)}`
    : inicio === fim ? formatarDia(inicio) : `${formatarDia(inicio)} a ${formatarDia(fim)}`;
  const anoAtual = Number(hojeStr.slice(0, 4));
  const anos = Array.from({ length: Math.max(1, anoAtual - PRIMEIRO_ANO + 1) }, (_, i) => anoAtual - i);

  // Dashboard: acompanha o filtro escolhido (hoje, data, semana ou mês)
  const pedidosValidos = pedidos.filter((p) => p.status !== 'cancelado');
  const faturamento = pedidosValidos.reduce((s, p) => s + totalComTaxa(p), 0);
  const entregas = pedidosValidos.filter((p) => p.modo === 'entrega').length;
  const retiradas = pedidosValidos.filter((p) => p.modo === 'retirada').length;
  const rotuloPeriodo = ehHoje ? 'hoje' : busca?.tipo === 'semana' ? 'na semana' : busca?.tipo === 'mes' ? 'no mês' : `em ${descricaoPeriodo}`;

return (
    <div className="max-w-4xl mx-auto">
           <h1 className="text-lg sm:text-xl font-bold text-green-dark mb-4">Pedidos</h1>

      <form onSubmit={buscar} className="bg-white rounded-2xl shadow p-3 sm:p-4 mb-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink/60 mr-1">Buscar pedidos por</span>
          {TIPOS.map(([tipo, nome]) => (
            <button
              key={tipo}
              type="button"
              aria-pressed={tipoFiltro === tipo}
              onClick={() => escolherTipo(tipo)}
              className={`text-sm font-semibold px-3 py-1.5 rounded-lg border transition ${tipoFiltro === tipo ? 'bg-green-dark text-white border-green-dark' : 'bg-white border-ink/10 text-ink/60 hover:bg-cream'}`}
            >
              {nome}
            </button>
          ))}
        </div>

        {tipoFiltro !== 'hoje' && (
          <div className="flex flex-wrap items-center gap-2 mt-3">
            {tipoFiltro === 'mes' ? (
              <>
                <select
                  aria-label="Mês"
                  value={mesFiltro.slice(5)}
                  onChange={(e) => setMesFiltro(`${mesFiltro.slice(0, 4)}-${e.target.value}`)}
                  className="text-sm border rounded-lg px-3 py-2 bg-white"
                >
                  {MESES.map((nome, i) => <option key={nome} value={String(i + 1).padStart(2, '0')}>{nome}</option>)}
                </select>
                <select
                  aria-label="Ano"
                  value={mesFiltro.slice(0, 4)}
                  onChange={(e) => setMesFiltro(`${e.target.value}-${mesFiltro.slice(5)}`)}
                  className="text-sm border rounded-lg px-3 py-2 bg-white"
                >
                  {anos.map((ano) => <option key={ano} value={ano}>{ano}</option>)}
                </select>
              </>
            ) : (
              <input
                type="date"
                required
                aria-label={tipoFiltro === 'semana' ? 'Um dia da semana desejada' : 'Data'}
                max={hojeStr}
                value={diaFiltro}
                onChange={(e) => setDiaFiltro(e.target.value)}
                className="text-sm border rounded-lg px-3 py-2 bg-white"
              />
            )}
            <button type="submit" className="bg-orange text-white text-sm font-bold px-4 py-2 rounded-lg">Buscar</button>
            {tipoFiltro === 'semana' && (
              <span className="text-xs text-ink/50">Escolha qualquer dia: a busca traz a semana inteira, de segunda a domingo.</span>
            )}
          </div>
        )}
      </form>

      <p className="text-sm font-semibold text-ink/70 mb-3" aria-live="polite">
        {ehHoje ? `Pedidos de hoje (${descricaoPeriodo})` : `Pedidos de ${descricaoPeriodo}`}
        {carregando && <span className="font-normal text-ink/40"> · carregando…</span>}
      </p>
      {erro && (
        <p className="text-sm text-red-600 mb-3">
          Não foi possível carregar os pedidos.{' '}
          <button type="button" onClick={() => carregar()} className="underline font-semibold">Tentar de novo</button>
        </p>
      )}

      {/* Dashboard: acompanha o filtro escolhido */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 mb-2">
        <div className="bg-white rounded-2xl shadow p-3 sm:p-4">
          <div className="text-xl sm:text-2xl font-extrabold text-green-dark">{pedidosValidos.length}</div>
          <div className="text-xs text-ink/50 font-semibold">Pedidos {rotuloPeriodo}</div>
        </div>
        <div className="bg-white rounded-2xl shadow p-3 sm:p-4">
          <div className="text-xl sm:text-2xl font-extrabold text-green-dark">R$ {faturamento.toFixed(2)}</div>
          <div className="text-xs text-ink/50 font-semibold">Faturamento {rotuloPeriodo}</div>
        </div>
        <div className="bg-white rounded-2xl shadow p-3 sm:p-4">
          <div className="text-xl sm:text-2xl font-extrabold text-orange-dark">{entregas}</div>
          <div className="text-xs text-ink/50 font-semibold">Entregas</div>
        </div>
        <div className="bg-white rounded-2xl shadow p-3 sm:p-4">
          <div className="text-xl sm:text-2xl font-extrabold text-orange-dark">{retiradas}</div>
          <div className="text-xs text-ink/50 font-semibold">Retiradas</div>
        </div>
      </div>
      <p className="text-xs text-ink/40 mb-5">
        Valores de {descricaoPeriodo}. O faturamento inclui ...
      </p>

      <div className="flex flex-col gap-3">
        {pedidos.length === 0 && !carregando && !erro && (
          <p className="text-ink/40 text-sm">
            Nenhum pedido {ehHoje ? 'hoje ainda' : 'neste período'}.
          </p>
        )}
        {pedidos.map((p) => {
          const taxaEditando = taxasEditando[p.id];
          const aviso = AVISO_CLIENTE[avisos[p.id]];
          return (
            <div key={p.id} className="bg-white rounded-2xl shadow p-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-bold text-base sm:text-lg">#{p.codigo}</span>
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${STATUS_COR[p.status]}`}>{STATUS_LABEL[p.status]}</span>
                    {p.origem === 'ifood' && <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-500 text-white">iFood</span>}
                  </div>
                  <div className="font-semibold truncate">{p.nome_cliente}</div>
                                    {p.telefone && (
                    <div className="text-sm text-ink/60 flex items-center gap-2 flex-wrap">
                      📞{' '}
                      <a href={`tel:${p.telefone}`} className="underline">{formatarTelefone(p.telefone)}</a>
                      <a
                        href={`https://wa.me/55${p.telefone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-[#128C4A] underline"
                      >
                        WhatsApp
                      </a>
                    </div>
                  )}
                  <div className="text-sm text-ink/50">
                    {p.modo === 'entrega' ? `Entrega — ${p.endereco}` : 'Retirada no restaurante'} · {p.forma_pagamento} · R$ {totalComTaxa(p).toFixed(2)}
                  </div>
                  <div className="text-xs text-ink/40 mt-0.5">
                    Confirmado em {new Date(p.created_at).toLocaleString('pt-BR')}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap sm:flex-shrink-0">
                  {p.status === 'novo' && (
                    <button
                      onClick={() => preparar(p.id)}
                      disabled={avisos[p.id] === 'enviando'}
                      className="bg-green text-white text-sm font-bold px-4 py-2 rounded-lg whitespace-nowrap w-full sm:w-auto disabled:opacity-50"
                    >
                      👨‍🍳 Preparar
                    </button>
                  )}
                  <select
                    value={p.status}
                    onChange={(e) => mudarStatus(p.id, e.target.value as Pedido['status'])}
                    className="text-sm border rounded-lg px-2 py-1.5 flex-1 sm:flex-initial min-w-0"
                  >
                    {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <Link
                    href={`/admin/pedidos/${p.id}/imprimir`}
                    target="_blank"
                    className="bg-ink text-white text-sm font-bold px-3 py-2 rounded-lg whitespace-nowrap"
                  >
                    🖨️ Imprimir
                  </Link>
                  <button
                    onClick={() => alternarExpandir(p.id)}
                    className="w-9 h-9 flex items-center justify-center rounded-lg border border-ink/10 text-ink/50 hover:bg-cream transition flex-shrink-0"
                    title="Ver resumo do pedido"
                  >
                    <span className={`transition-transform ${expandido[p.id] ? 'rotate-180' : ''}`}>▾</span>
                  </button>
                </div>
              </div>

              {aviso && (
                <p role="status" className={`mt-2 text-xs font-semibold ${aviso.ok ? 'text-green-dark' : 'text-red-600'}`}>
                  {aviso.texto}
                </p>
              )}

              {p.modo === 'entrega' && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm bg-cream rounded-lg px-3 py-2">
                  <span className="font-semibold text-ink/70">🛵 Taxa de entrega: R$</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={taxaEditando !== undefined ? taxaEditando : (p.taxa_entrega != null ? Number(p.taxa_entrega).toFixed(2) : '')}
                    onChange={(e) => setTaxasEditando((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    onBlur={() => salvarTaxa(p)}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                    className="w-20 border rounded px-2 py-1 bg-white"
                  />
                  <span className="text-xs text-ink/40">
                    {p.taxa_entrega == null ? 'não definida (deixe 0 se for sem custo)' : `Subtotal R$ ${Number(p.total).toFixed(2)} + taxa`}
                  </span>
                </div>
              )}

              {expandido[p.id] && (
                <div className="mt-3 pt-3 border-t border-dashed border-ink/10 text-sm">
                  {p.observacoes && (
                    <div className="mb-3 bg-cream-2 rounded-lg p-2 text-xs text-ink/70">
                      <b>Observações do cliente:</b> {p.observacoes}
                    </div>
                  )}
                  {carregandoDetalhe[p.id] && <p className="text-ink/40 text-xs">Carregando resumo…</p>}
                  {!carregandoDetalhe[p.id] && (detalhes[p.id] || []).map((m: any) => {
                                        const partes = [
                      m.arroz?.nome, m.feijao?.nome,
                      m.pedido_marmita_massas?.length ? `Massa: ${m.pedido_marmita_massas.map((x: any) => x.itens_estoque?.nome).join(' / ')}` : null,
                      m.pedido_marmita_guarnicoes?.length ? m.pedido_marmita_guarnicoes.map((g: any) => g.itens_estoque?.nome).join(' / ') : null,
                      m.salada?.nome, m.carne?.nome,
                    ].filter(Boolean);
                    return (
                      <div key={m.numero} className="mb-2">
                        <div className="font-bold text-green-dark">Marmita {m.numero} — {m.tamanho?.nome}</div>
                        <div className="text-ink/60 text-xs">{partes.length ? partes.join(', ') : 'sem acompanhamentos escolhidos'}</div>
                        {m.pedido_marmita_extra_carnes?.length > 0 ? (
                          <div className="text-ink/60 text-xs">
                            + {m.extra?.nome}: {m.pedido_marmita_extra_carnes.map((e: any) => `${e.quantidade}x ${e.itens_estoque?.nome}`).join(', ')}
                          </div>
                        ) : m.extra?.nome ? (
                          <div className="text-ink/60 text-xs">+ {m.extra.nome}</div>
                        ) : null}
                      </div>
                    );
                  })}
                  {!carregandoDetalhe[p.id] && (detalhes[p.id] || []).length === 0 && (
                    <p className="text-ink/40 text-xs">Sem detalhes de marmitas para este pedido.</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}