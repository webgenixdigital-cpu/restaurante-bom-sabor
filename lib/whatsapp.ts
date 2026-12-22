// Envio de WhatsApp pela Evolution API v2 (mesmo servidor do Genix Agenda) — SOMENTE no servidor
//   POST {EVOLUTION_API_URL}/message/sendText/{EVOLUTION_INSTANCE}   { number, text }
// O número que envia é o que estiver conectado na instância. EVOLUTION_INSTANCE_TOKEN é o
// token dessa instância (não use aqui a chave global do servidor).
const TIMEOUT_MS = 10_000;

export type ResultadoEnvio =
  | 'enviado'
  | 'nao_configurado'
  | 'desconectado'
  | 'numero_invalido'
  | 'incerto' // tempo esgotado ou queda de rede: a mensagem pode ter saído
  | 'falhou';

export async function enviarWhatsApp(telefone: string, texto: string): Promise<ResultadoEnvio> {
  const base = (process.env.EVOLUTION_API_URL || '').trim().replace(/\/+$/, '');
  const instancia = (process.env.EVOLUTION_INSTANCE || '').trim();
  const token = (process.env.EVOLUTION_INSTANCE_TOKEN || '').trim();
  if (!base || !instancia || !token) return 'nao_configurado';

  const digitos = telefone.replace(/\D/g, '');
  const numero = /^55\d{10,11}$/.test(digitos) ? digitos : `55${digitos}`;
  if (!/^55\d{10,11}$/.test(numero)) return 'numero_invalido';

  try {
    const res = await fetch(`${base}/message/sendText/${encodeURIComponent(instancia)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: token },
      body: JSON.stringify({ number: numero, text: texto }),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return 'enviado';

    const erro = await res.text().catch(() => '');
    console.error('WhatsApp Bom Sabor: envio recusado, status', res.status);
    if ([401, 403, 404].includes(res.status) || /connection closed|not connected|disconnected/i.test(erro)) {
      return 'desconectado';
    }
    if (/"exists"\s*:\s*false/i.test(erro)) return 'numero_invalido';
    return 'falhou';
  } catch (e) {
    console.error('WhatsApp Bom Sabor: sem resposta do servidor', (e as Error)?.name);
    return 'incerto';
  }
}

export function textoPreparando(p: { nome_cliente: string; codigo: number }) {
  const primeiroNome = p.nome_cliente.trim().split(/\s+/)[0];
  return `Olá, ${primeiroNome}! 👋\n\nSeu pedido *#${p.codigo}* na *Cantina Bom Sabor* já está sendo preparado. 🍽️\n\nObrigado pela preferência!`;
}
