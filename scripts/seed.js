// Dados FICTÍCIOS para desenvolvimento
import { env } from '../src/config/env.js';
import { pool, withTransaction } from '../src/db/pool.js';

if (env.NODE_ENV === 'production') throw new Error('seed bloqueado em produção');
await withTransaction(async (db) => {
  const id = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.id;
  const exam = await id("INSERT INTO exams (slug,title,city,state,published) VALUES ('exemplo','Concurso de Exemplo (fictício)','Cidade Exemplo','CE',true) ON CONFLICT DO NOTHING RETURNING id");
  if (!exam) return;
  const role = await id("INSERT INTO roles (exam_id,slug,title,price_cents) VALUES ($1,'agente','Agente Administrativo',2990) RETURNING id", [exam]);
  for (const [slug, title, free] of [['crase', 'Crase', true], ['pontuacao', 'Pontuação', false]]) {
    const topic = await id("INSERT INTO topics (exam_id,role_id,discipline,slug,title,content_md,published,is_free_sample) VALUES ($1,$2,'Português',$3,$4,'## Resumo\n\nTexto de **exemplo**.',true,$5) RETURNING id", [exam, role, slug, title, free]);
    await db.query("INSERT INTO questions (topic_id,num,kind,statement,answer,comment) VALUES ($1,1,'certo_errado','Item fictício cujo gabarito é Certo.','C','Comentário de exemplo.')", [topic]);
  }
});
await pool.end();
