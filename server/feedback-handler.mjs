// POST /api/feedback (feature 35): stores one anonymous feedback answer.
// Same front door as the trusted APIs (app origin only, no previews,
// JSON only, App Check proof), but no identity: the request carries no
// sign-in token and nothing about the person or the poll is stored.
import { adminCheck, adminDb, emulatorMode } from './admin.mjs';
import { allowedOrigins } from './handler.mjs';
import { saveFeedback, validateFeedback } from './feedback.mjs';

const MAX_BYTES = 4000;

export async function feedbackHandler(req, res, { db = adminDb, now = Date.now } = {}) {
  const send = (status, body) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'POST') return send(405, { error: 'Request refused' });
  if (!allowedOrigins().includes(req.headers.origin) || (!emulatorMode && process.env.VERCEL_ENV === 'preview')
    || req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return send(403, { error: 'Request refused' });
  if (Number(req.headers['content-length']) > MAX_BYTES) return send(413, { error: 'Request too large' });
  try {
    if (!emulatorMode) {
      const proof = req.headers['x-firebase-appcheck'];
      if (typeof proof !== 'string') return send(401, { error: 'Request refused' });
      await adminCheck.verifyToken(proof);
    }
    let body = req.body;
    if (body === undefined) {
      const chunks = []; let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > MAX_BYTES) return send(413, { error: 'Request too large' });
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks).toString('utf8');
    }
    if (Buffer.isBuffer(body)) body = body.toString('utf8');
    if (typeof body === 'string') body = JSON.parse(body);
    await saveFeedback(db, validateFeedback(body), now());
    return send(200, { ok: true });
  } catch {
    // Never echo provider errors or document paths
    return send(400, { error: 'Request refused' });
  }
}
