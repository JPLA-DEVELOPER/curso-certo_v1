import { z } from 'zod';

const text = z.coerce.string().max(600).catch('');
export const landingContent = z.object({ headline: text, subheadline: text, benefits: z.array(text).max(12).catch([]), faq: z.array(z.object({ q: text, a: text })).max(12).catch([]) });
export const LANDING_RULES = `Escreva em português o texto de uma página de vendas de curso preparatório para o cargo informado.
Use apenas os dados recebidos. Não prometa aprovação, não invente números, depoimentos, vagas, salários, datas, descontos ou urgência. Não cite preço.`;
// o formato fica fora do texto editável, para uma edição não quebrar a geração
export const LANDING_FORMAT = `Sobre o produto: as aulas são completas e escritas (nunca as chame de resumos nem de videoaulas) e a plataforma permite que o aluno faça os próprios resumos. Responda apenas JSON: {"headline":"título curto","subheadline":"uma frase","benefits":["até 6 itens"],"faq":[{"q":"","a":""}]}`;
