import { parentPort, workerData } from 'node:worker_threads';
import { extractText, getDocumentProxy } from 'unpdf';

const { text } = await extractText(await getDocumentProxy(workerData, { verbosity: 0 }), { mergePages: false });
parentPort.postMessage(text);
