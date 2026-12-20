import { apiHeaders } from '../firebase';

// Sends one anonymous feedback answer (feature 35). apiHeaders(null)
// adds only the App Check proof, never a sign-in token, so the server
// cannot link the answer to a person.
export async function sendFeedback(entry) {
  const response = await fetch('/api/feedback', {
    method: 'POST',
    headers: await apiHeaders(null),
    body: JSON.stringify(entry)
  });
  if (!response.ok) throw new Error('feedback-failed');
}
