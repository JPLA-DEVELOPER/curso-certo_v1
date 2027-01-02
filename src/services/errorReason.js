// Traduz o erro técnico em um motivo que o administrador entende
export function reason(err) {
  const text = String(err?.message ?? err ?? '').trim();
  if (err?.code && /^[a-z_]+$/.test(err.code)) return err.code; // o painel tem a frase de cada código
  if (Array.isArray(err?.issues)) {
    const where = [...new Set(err.issues.map((i) => (i.path?.[0] === 'questions' && i.path.length === 1 ? 'a IA precisa enviar de 10 a 30 questões' : `campo ${i.path?.join('.') || 'resposta'}: ${i.message}`)))];
    return `A resposta da IA veio fora do formato (${where.slice(0, 3).join('; ')}).`;
  }
  const status = err?.status ?? Number(/(?:Gemini|revisor) (\d{3})/.exec(text)?.[1]);
  if (status === 429) return 'Limite de pedidos da IA atingido (por minuto ou por dia).';
  if (status === 503) return 'A IA está sobrecarregada no momento.';
  if ([400, 401, 403].includes(status)) return `A IA recusou o pedido (erro ${status}). Confira a chave GEMINI_API_KEY, o modelo escolhido e o tamanho das fontes.${err?.detail ? ` Resposta do Gemini: ${err.detail}` : ''}`;
  if (status === 404) return 'O modelo de IA escolhido não existe ou não está disponível (erro 404).';
  if (status >= 500) return `O serviço da IA falhou (erro ${status}).`;
  if (err?.name === 'TimeoutError' || /timeout|aborted/i.test(text)) return 'A IA demorou demais para responder.';
  if (/fetch failed|ECONN|ENOTFOUND/i.test(text)) return 'Falha de conexão com um serviço externo.';
  if (/MAX_TOKENS/.test(text) || /Unterminated|end of JSON/i.test(text)) return 'A resposta da IA veio cortada por ser longa demais.';
  if (err instanceof SyntaxError || /JSON/.test(text) && /Unexpected|position/.test(text)) return 'A IA respondeu fora do formato esperado (JSON inválido).';
  return text || 'Erro sem descrição.';
}
