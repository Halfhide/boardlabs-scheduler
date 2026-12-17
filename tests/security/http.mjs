import { createServer } from 'node:http';
import { trustedHandler } from '../../server/handler.mjs';
import { statsHandler } from '../../server/stats-handler.mjs';
createServer((req, res) => (req.url.split('?')[0] === '/api/stats'
  ? statsHandler(req, res)
  : trustedHandler(req, res, req.url.split('/').at(-1)))).listen(15175, '127.0.0.1');
