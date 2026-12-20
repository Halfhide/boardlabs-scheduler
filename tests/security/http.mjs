import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { trustedHandler } from '../../server/handler.mjs';
import { statsHandler } from '../../server/stats-handler.mjs';
import { pollPreviewHandler } from '../../server/poll-preview.mjs';
import { feedbackHandler } from '../../server/feedback-handler.mjs';
// The preview function normally fetches the deployed index.html; locally
// it gets the repo's own, so the test never reaches production.
const localShell = async () => ({ ok: true, text: async () => readFileSync('index.html', 'utf8') });
createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/api/stats') return statsHandler(req, res);
  if (url.pathname === '/api/feedback') return feedbackHandler(req, res);
  if (url.pathname === '/api/poll-preview') {
    req.query = Object.fromEntries(url.searchParams);
    return pollPreviewHandler(req, res, { fetchImpl: localShell });
  }
  return trustedHandler(req, res, req.url.split('/').at(-1));
}).listen(15175, '127.0.0.1');
