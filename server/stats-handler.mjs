// GET /api/stats (feature 26): the usage stats behind the private
// /stats page. Read-only. Only accounts whose verified email is listed in
// the STATS_ADMIN_EMAILS env var (comma-separated, set in Vercel, never
// committed) get an answer; everyone else, including a missing App Check
// proof or a guest identity, gets the same "not found".
import { FieldPath } from 'firebase-admin/firestore';
import { adminAuth, adminCheck, adminDb, emulatorMode } from './admin.mjs';
import { buildReport, createStatsAccumulator, forEachPoll, listAllUsers, mergeWeeks, readStoredWeeks } from './stats.mjs';
import { readFeedback } from './feedback.mjs';

export function adminEmails() {
  return (process.env.STATS_ADMIN_EMAILS || '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean);
}

export async function isStatsAdmin(token) {
  const allowed = adminEmails();
  if (!allowed.length || typeof token !== 'string' || !token) return false;
  try {
    const identity = await adminAuth.verifyIdToken(token, true);
    return identity.firebase?.sign_in_provider !== 'anonymous'
      && identity.email_verified === true
      && typeof identity.email === 'string'
      && allowed.includes(identity.email.toLowerCase());
  } catch {
    return false;
  }
}

export async function collectStats(now = Date.now()) {
  const accumulator = createStatsAccumulator(now);
  const [, stored, users, feedback] = await Promise.all([
    forEachPoll(adminDb, FieldPath.documentId(), poll => accumulator.add(poll)),
    readStoredWeeks(adminDb),
    listAllUsers(adminAuth),
    readFeedback(adminDb),
  ]);
  return { ...buildReport({ weeks: mergeWeeks(stored, accumulator.weeks()), live: accumulator.live(), users, now }), feedback };
}

export async function statsHandler(req, res) {
  const send = (status, body) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'GET') return send(405, { error: 'Request refused' });
  const notFound = () => send(404, { error: 'Not found' });
  if (!emulatorMode) {
    const proof = req.headers['x-firebase-appcheck'];
    if (typeof proof !== 'string') return notFound();
    try { await adminCheck.verifyToken(proof); } catch { return notFound(); }
  }
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if (!(await isStatsAdmin(token))) return notFound();
  try {
    return send(200, await collectStats());
  } catch (error) {
    // Never echo provider errors or document paths
    console.error('Usage stats failed:', error?.code || error?.name || 'error');
    return send(500, { error: 'Stats unavailable' });
  }
}
