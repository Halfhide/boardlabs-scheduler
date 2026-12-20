// Feedback prompts (feature 35). One tap from voters ("Was voting
// easy?") and from organizers once their dates have passed ("Will you
// use MeepleTime next time?"), with an optional comment. Answers are
// anonymous on purpose: no name, no account, no poll, only the answer,
// the comment, the interface language and the time. They live in the
// server-only _feedback collection (Firestore rules deny unmatched
// paths), show on the private /stats page and are deleted after
// FEEDBACK_RETENTION_DAYS by the nightly expiry job.
export const FEEDBACK_ANSWERS = { voter: ['up', 'down'], organizer: ['yes', 'maybe', 'no'] };
export const COMMENT_MAX = 500;
export const FEEDBACK_RETENTION_DAYS = 365;
const COLLECTION = '_feedback';

// A first answer counts; a comment sent afterwards arrives as a
// follow-up of the same answer and is not counted twice.
export function validateFeedback(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('invalid-body');
  if (Object.keys(body).some((key) => !['kind', 'answer', 'comment', 'lang', 'followUp'].includes(key))) throw new Error('invalid-fields');
  const { kind, answer } = body;
  if (!Object.hasOwn(FEEDBACK_ANSWERS, kind) || !FEEDBACK_ANSWERS[kind].includes(answer)) throw new Error('invalid-answer');
  if (body.comment !== undefined && typeof body.comment !== 'string') throw new Error('invalid-comment');
  const comment = (body.comment ?? '').replace(/\s+/g, ' ').trim().slice(0, COMMENT_MAX);
  const followUp = body.followUp === true;
  if (body.followUp !== undefined && typeof body.followUp !== 'boolean') throw new Error('invalid-follow-up');
  if (followUp && !comment) throw new Error('empty-follow-up');
  return { kind, answer, comment, lang: body.lang === 'pl' ? 'pl' : 'en', followUp };
}

export async function saveFeedback(db, entry, now = Date.now()) {
  await db.collection(COLLECTION).add({ ...entry, createdAt: new Date(now) });
}

const millis = (value) => (typeof value?.toMillis === 'function' ? value.toMillis() : value instanceof Date ? value.getTime() : Number(value) || 0);

export function summarizeFeedback(entries, recentCount = 20) {
  const counts = Object.fromEntries(Object.entries(FEEDBACK_ANSWERS).map(([kind, answers]) => [kind, Object.fromEntries(answers.map((a) => [a, 0]))]));
  for (const entry of entries) {
    if (!entry.followUp && counts[entry.kind] && entry.answer in counts[entry.kind]) counts[entry.kind][entry.answer] += 1;
  }
  const recent = entries
    .filter((entry) => typeof entry.comment === 'string' && entry.comment)
    .sort((a, b) => millis(b.createdAt) - millis(a.createdAt))
    .slice(0, recentCount)
    .map((entry) => ({ kind: entry.kind, answer: entry.answer, comment: entry.comment, lang: entry.lang, day: new Date(millis(entry.createdAt)).toISOString().slice(0, 10) }));
  return { counts, recent };
}

export async function readFeedback(db) {
  const snapshot = await db.collection(COLLECTION).orderBy('createdAt', 'desc').limit(1000).get();
  return summarizeFeedback(snapshot.docs.map((doc) => doc.data()));
}

export async function expireFeedback(db, now = Date.now()) {
  const cutoff = new Date(now - FEEDBACK_RETENTION_DAYS * 86400000);
  let deleted = 0;
  for (;;) {
    const snapshot = await db.collection(COLLECTION).where('createdAt', '<', cutoff).limit(400).get();
    if (snapshot.empty || !snapshot.docs.length) return deleted;
    const batch = db.batch();
    for (const doc of snapshot.docs) batch.delete(doc.ref);
    await batch.commit();
    deleted += snapshot.docs.length;
    if (snapshot.docs.length < 400) return deleted;
  }
}
