import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ db: { collection: vi.fn(), batch: vi.fn() } }));
vi.mock('firebase-admin/app', () => ({ getApps: () => [{}], initializeApp: vi.fn(), cert: vi.fn() }));
vi.mock('firebase-admin/firestore', () => ({ getFirestore: () => mocks.db, FieldPath: { documentId: () => 'id' } }));
import handler from '../api/expire-polls';
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv('CRON_SECRET', 'synthetic'); vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', '{}'); });
afterEach(() => vi.unstubAllEnvs());
const response = () => ({ setHeader: vi.fn(), end: vi.fn() });
it('requires cron authentication before any database access', async () => {
  const res = response(); await handler({ headers: {} }, res);
  expect(res.statusCode).toBe(401); expect(mocks.db.collection).not.toHaveBeenCalled();
});
it('expires both legacy and trusted polls while retaining future and malformed dates', async () => {
  const deleted = [];
  mocks.db.batch.mockImplementation(() => ({ delete: ref => deleted.push(ref), commit: async () => {} }));
  mocks.db.collection.mockImplementation(name => {
    const query = { orderBy: () => query, limit: () => query, get: async () => ({ size: 3, docs: [
      { id: 'old', ref: `${name}/old`, data: () => ({ dates: [{ date: '2020-01-01' }] }) },
      { id: 'future', ref: `${name}/future`, data: () => ({ dates: [{ date: '2999-01-01' }] }) },
      { id: 'broken', ref: `${name}/broken`, data: () => ({ dates: [] }) },
    ] }) }; return query;
  });
  const res = response(); await handler({ headers: { authorization: 'Bearer synthetic' } }, res);
  expect(res.statusCode).toBe(200);
  expect(deleted).toEqual(['polls/old', 'pollsV2/old']);
  expect(JSON.parse(res.end.mock.calls[0][0])).toMatchObject({ scanned: 6, deleted: 2 });
});
it('stores weekly usage totals counted before the expiry, and a failed snapshot never blocks the expiry', async () => {
  const deleted = [], stored = [];
  mocks.db.batch.mockImplementation(() => ({ delete: ref => deleted.push(ref), set: (ref, value) => stored.push([ref, value]), commit: async () => {} }));
  mocks.db.collection.mockImplementation(name => {
    if (name === '_statsWeeks') return { get: async () => ({ docs: [] }), doc: id => `${name}/${id}` };
    const query = { orderBy: () => query, limit: () => query, get: async () => ({ size: 1, docs: [
      { id: 'old', ref: `${name}/old`, data: () => ({ createdAt: { toMillis: () => Date.parse('2019-12-30T10:00:00Z') }, dates: [{ date: '2020-01-01', votes: [], comments: [] }] }) },
    ] }) }; return query;
  });
  const res = response(); await handler({ headers: { authorization: 'Bearer synthetic' } }, res);
  expect(deleted).toEqual(['polls/old', 'pollsV2/old']);
  expect(stored).toHaveLength(1);
  expect(stored[0][0]).toBe('_statsWeeks/2019-12-30');
  expect(stored[0][1]).toMatchObject({ week: '2019-12-30', polls: 2 });
  expect(JSON.parse(res.end.mock.calls[0][0])).toMatchObject({ deleted: 2, statsWeeks: 1 });

  mocks.db.collection.mockImplementation(name => {
    if (name === '_statsWeeks') return { get: async () => { throw new Error('unavailable'); } };
    const query = { orderBy: () => query, limit: () => query, get: async () => ({ size: 0, docs: [] }) }; return query;
  });
  const failed = response(); await handler({ headers: { authorization: 'Bearer synthetic' } }, failed);
  expect(failed.statusCode).toBe(200);
  expect(JSON.parse(failed.end.mock.calls[0][0])).toMatchObject({ statsWeeks: 'failed' });
});
