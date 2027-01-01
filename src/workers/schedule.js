// Decide se o agendamento externo (GitHub) pode rodar. Erro de banco interrompe, em vez de cair na API.
export async function skipReason(db) {
  const { rows } = await db.query("SELECT key, value FROM app_settings WHERE key IN ('ai_routing', 'auto_paused')");
  const saved = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const routing = saved.ai_routing ? JSON.parse(saved.ai_routing) : {};
  if ((routing.tasks?.aula?.via || routing.via) === 'local') return 'aulas configuradas para o chat no PC';
  if (saved.auto_paused === '1') return 'geração pausada no painel';
  return '';
}
