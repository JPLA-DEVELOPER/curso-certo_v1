import { createHash, createHmac } from 'node:crypto';

const sha = (v) => createHash('sha256').update(v).digest('hex');
const mac = (key, v) => createHmac('sha256', key).update(v).digest();
const enc = (v) => encodeURIComponent(v).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// URL temporária (AWS Signature V4): o navegador envia e baixa direto do armazenamento
export function presign({ method, host, path, accessKey, secret, region = 'auto', expires = 3600, now = new Date() }) {
  const date = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const scope = `${date.slice(0, 8)}/${region}/s3/aws4_request`;
  const uri = path.split('/').map(enc).join('/');
  const query = [['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'], ['X-Amz-Credential', `${accessKey}/${scope}`], ['X-Amz-Date', date],
    ['X-Amz-Expires', String(expires)], ['X-Amz-SignedHeaders', 'host']].map(([k, v]) => `${k}=${enc(v)}`).join('&');
  const request = [method, uri, query, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const key = [date.slice(0, 8), region, 's3', 'aws4_request'].reduce((k, part) => mac(k, part), `AWS4${secret}`);
  const signature = mac(key, ['AWS4-HMAC-SHA256', date, scope, sha(request)].join('\n')).toString('hex');
  return `https://${host}${uri}?${query}&X-Amz-Signature=${signature}`;
}

const { R2_ACCOUNT_ID: account, R2_ACCESS_KEY_ID: accessKey, R2_SECRET_ACCESS_KEY: secret, R2_BUCKET: bucket } = process.env;
export const r2Origin = account && accessKey && secret && bucket ? `https://${account}.r2.cloudflarestorage.com` : null;
export const r2Url = (method, key, expires) => presign({ method, host: new URL(r2Origin).host, path: `/${bucket}/${key}`, accessKey, secret, expires });
