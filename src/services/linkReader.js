import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { HttpError } from '../config/errors.js';

const internal = new BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]]) internal.addSubnet(ip, bits);

// só HTTPS público: impede que um link alcance a rede interna do servidor
async function check(url) {
  if (url.protocol !== 'https:' || isIP(url.hostname)) throw new HttpError(400, 'invalid_source');
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (addresses.some((a) => internal.check(a.address))) throw new HttpError(400, 'invalid_source');
}

export async function readLink(link) {
  try {
    let url = new URL(link);
    for (let hop = 0; hop < 4; hop++) {
      await check(url);
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
      if (res.status >= 300 && res.status < 400) { url = new URL(res.headers.get('location'), url); continue; }
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || Number(res.headers.get('content-length')) > 8e6 || !/pdf|html|text\/plain/.test(type)) break;
      const body = Buffer.from(await res.arrayBuffer());
      if (body.length > 8e6) break;
      if (type.includes('pdf')) return { url: url.href, mime: 'application/pdf', data: body };
      const charset = /charset=([\w-]+)/i.exec(type)?.[1] ?? (/charset=["']?(iso-8859-1|windows-1252)/i.test(body.subarray(0, 2000).toString()) ? 'windows-1252' : 'utf-8');
      const text = new TextDecoder(charset).decode(body)
        .replace(/<(script|style|nav|footer|header)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|li|h\d|tr)>|<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
      if (text.length < 200) break;
      return { url: url.href, mime: 'text/plain', data: Buffer.from(text.slice(0, 100_000)) };
    }
  } catch (err) {
    if (err.status) throw err;
  }
  throw new HttpError(400, 'invalid_source');
}
