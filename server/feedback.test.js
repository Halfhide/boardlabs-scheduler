import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ check: vi.fn() }));
vi.mock('./admin.mjs', () => ({ emulatorMode: false, adminCheck: { verifyToken: mocks.check }, adminDb: {} }));
import { expireFeedback, summarizeFeedback, validateFeedback } from './feedback.mjs';
import { feedbackHandler } from './feedback-handler.mjs';

const fakeDb = () => {
  const added = [];
  return { added, collection: vi.fn(() => ({ add: async (doc) => { added.push(doc); } })) };
};
async function call({ body = { kind: 'voter', answer: 'up', lang: 'en' }, headers = {}, method = 'POST', db = fakeDb() } = {}) {
  const res = { setHeader: vi.fn(), end: vi.fn() };
  await feedbackHandler({ method, headers: { origin: 'https://app.meepletime.today', 'content-type': 'application/json', 'x-firebase-appcheck': 'proof', ...headers }, body }, res, { db, now: () => Date.parse('2026-12-20T12:00:00Z') });
  return { res, db };
}
beforeEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); mocks.check.mockResolvedValue({ appId: 'app' }); });

describe('feedback validation', () => {
  it('accepts only the known answers for each kind', () => {
    expect(validateFeedback({ kind: 'voter', answer: 'up' })).toEqual({ kind: 'voter', answer: 'up', comment: '', lang: 'en', followUp: false });
    expect(validateFeedback({ kind: 'organizer', answer: 'maybe', lang: 'pl' }).lang).toBe('pl');
    for (const bad of [{ kind: 'voter', answer: 'yes' }, { kind: 'organizer', answer: 'up' }, { kind: 'admin', answer: 'up' }, { kind: 'toString', answer: 'up' }, null, [], 'up'])
      expect(() => validateFeedback(bad)).toThrow();
  });
  it('refuses unknown fields, so nothing identifying can be smuggled in', () => {
    expect(() => validateFeedback({ kind: 'voter', answer: 'up', pollId: 'v2_x' })).toThrow();
    expect(() => validateFeedback({ kind: 'voter', answer: 'up', name: 'Ann' })).toThrow();
  });
  it('trims and caps comments, and a follow-up needs a comment', () => {
    const entry = validateFeedback({ kind: 'voter', answer: 'down', comment: '  too   many\nclicks  ', followUp: true });
    expect(entry.comment).toBe('too many clicks');
    expect(validateFeedback({ kind: 'voter', answer: 'up', comment: 'x'.repeat(900) }).comment).toHaveLength(500);
    expect(() => validateFeedback({ kind: 'voter', answer: 'up', followUp: true })).toThrow();
    expect(() => validateFeedback({ kind: 'voter', answer: 'up', comment: 5 })).toThrow();
  });
});

describe('feedback summary', () => {
  it('counts first answers only and lists the newest comments', () => {
    const at = (iso) => ({ toMillis: () => Date.parse(iso) });
    const summary = summarizeFeedback([
      { kind: 'voter', answer: 'up', createdAt: at('2026-12-18T10:00:00Z') },
      { kind: 'voter', answer: 'up', comment: 'easy', followUp: true, lang: 'en', createdAt: at('2026-12-19T10:00:00Z') },
      { kind: 'voter', answer: 'down', comment: 'confusing', lang: 'pl', createdAt: at('2026-12-20T10:00:00Z') },
      { kind: 'organizer', answer: 'maybe', createdAt: at('2026-12-17T10:00:00Z') }
    ]);
    expect(summary.counts).toEqual({ voter: { up: 1, down: 1 }, organizer: { yes: 0, maybe: 1, no: 0 } });
    expect(summary.recent.map((r) => r.comment)).toEqual(['confusing', 'easy']);
    expect(summary.recent[0]).toEqual({ kind: 'voter', answer: 'down', comment: 'confusing', lang: 'pl', day: '2026-12-20' });
  });
});

describe('POST /api/feedback', () => {
  it('stores an anonymous answer after App Check, with no identity and a timestamp', async () => {
    const { res, db } = await call();
    expect(res.statusCode).toBe(200);
    expect(mocks.check).toHaveBeenCalledWith('proof');
    expect(db.collection).toHaveBeenCalledWith('_feedback');
    expect(db.added).toEqual([{ kind: 'voter', answer: 'up', comment: '', lang: 'en', followUp: false, createdAt: new Date('2026-12-20T12:00:00Z') }]);
  });
  it('refuses other origins, previews, other methods and non-JSON without storing anything', async () => {
    for (const request of [{ headers: { origin: 'https://evil.example' } }, { method: 'GET' }, { headers: { 'content-type': 'text/plain' } }]) {
      const { res, db } = await call(request);
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
      expect(db.added).toEqual([]);
    }
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect((await call()).res.statusCode).toBe(403);
  });
  it('refuses a missing or invalid App Check proof and invalid answers', async () => {
    expect((await call({ headers: { 'x-firebase-appcheck': undefined } })).res.statusCode).toBe(401);
    mocks.check.mockRejectedValueOnce(new Error('provider detail'));
    const refused = await call();
    expect(refused.res.statusCode).toBe(400);
    expect(refused.res.end).toHaveBeenCalledWith('{"error":"Request refused"}');
    const invalid = await call({ body: { kind: 'voter', answer: 'yes' } });
    expect(invalid.res.statusCode).toBe(400);
    expect(invalid.db.added).toEqual([]);
  });
});

describe('feedback expiry', () => {
  it('deletes answers older than 12 months in batches', async () => {
    const deleted = [];
    const pages = [{ docs: [{ ref: 'a' }, { ref: 'b' }], empty: false }];
    const db = {
      collection: () => ({ where: (field, op, cutoff) => {
        expect([field, op]).toEqual(['createdAt', '<']);
        expect(cutoff.toISOString().slice(0, 10)).toBe('2025-12-20');
        return { limit: () => ({ get: async () => pages.shift() ?? { docs: [], empty: true } }) };
      } }),
      batch: () => ({ delete: (ref) => deleted.push(ref), commit: async () => {} })
    };
    expect(await expireFeedback(db, Date.parse('2026-12-20T12:00:00Z'))).toBe(2);
    expect(deleted).toEqual(['a', 'b']);
  });
});
