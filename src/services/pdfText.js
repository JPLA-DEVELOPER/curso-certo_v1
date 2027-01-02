// Lê o texto do PDF em outra thread: um arquivo pesado ou com defeito não trava o site
// (travado, o teste de saúde do Render falha e o serviço reinicia sem parar)
import { Worker } from 'node:worker_threads';

const LIMIT_MS = 90_000;

// devolve um texto por página, ou [] se não der para ler
export const pdfPages = (data) => new Promise((resolve) => {
  let worker; let timer;
  const done = (pages) => { clearTimeout(timer); resolve(pages); worker?.terminate(); };
  try {
    worker = new Worker(new URL('./pdfWorker.js', import.meta.url), { workerData: new Uint8Array(data), resourceLimits: { maxOldGenerationSizeMb: 256 } });
  } catch { return done([]); }
  timer = setTimeout(() => done([]), LIMIT_MS);
  worker.once('message', done).once('error', () => done([])).once('exit', () => done([]));
});
