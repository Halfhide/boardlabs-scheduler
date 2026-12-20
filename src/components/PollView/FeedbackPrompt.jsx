import { useState } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { sendFeedback } from '../../utils/feedback';

// One-tap feedback (feature 35). Voters see it after their first vote,
// organizers once the poll's dates have passed. Answers are anonymous:
// nothing about the person or the poll is sent. Once answered or
// dismissed, the prompt stays away (storageKey in this browser).
const ANSWERS = {
  voter: [['up', 'feedbackVoterYes'], ['down', 'feedbackVoterNo']],
  organizer: [['yes', 'feedbackOrgYes'], ['maybe', 'feedbackOrgMaybe'], ['no', 'feedbackOrgNo']]
};

function seen(storageKey) {
  try { return localStorage.getItem(storageKey) === '1'; } catch { return false; }
}
function remember(storageKey) {
  try { localStorage.setItem(storageKey, '1'); } catch { /* private mode: ask again next time */ }
}

export default function FeedbackPrompt({ kind, storageKey }) {
  const { t, lang } = useTranslation();
  const [hidden, setHidden] = useState(() => seen(storageKey));
  const [answer, setAnswer] = useState(null);
  const [comment, setComment] = useState('');
  const [state, setState] = useState('ask'); // ask | answered | sending | thanks | error

  if (hidden) return null;

  const dismiss = () => { remember(storageKey); setHidden(true); };
  const choose = async (value) => {
    setAnswer(value);
    setState('sending');
    try {
      await sendFeedback({ kind, answer: value, lang });
      remember(storageKey);
      setState('answered');
    } catch {
      setState('error');
    }
  };
  const sendComment = async (event) => {
    event.preventDefault();
    if (!comment.trim()) return;
    setState('sending');
    try {
      await sendFeedback({ kind, answer, comment: comment.trim(), lang, followUp: true });
      setState('thanks');
    } catch {
      setState('error');
    }
  };

  const question = kind === 'voter' ? t('feedbackVoterQuestion') : t('feedbackOrgQuestion');
  return (
    <section data-testid={`feedback-${kind}`} aria-label={t('feedbackLabel')} className="relative bg-sage-100 border border-sage-300 rounded-lg p-4 sm:p-5">
      {state !== 'thanks' && (
        <button type="button" onClick={dismiss} aria-label={t('feedbackDismiss')} className="absolute top-2 right-2 w-10 h-10 rounded-full text-neutral-600 hover:bg-ink/5 text-xl leading-none">×</button>
      )}
      {(state === 'ask' || (state === 'sending' && !comment) || (state === 'error' && !comment)) && (
        <>
          <p className="font-semibold text-ink pr-10">{question}</p>
          <div className="flex flex-wrap gap-2 mt-3">
            {ANSWERS[kind].map(([value, key]) => (
              <button
                key={value}
                type="button"
                disabled={state === 'sending'}
                onClick={() => choose(value)}
                className="px-4 py-2 rounded-full bg-surface border border-sage-300 text-ink font-medium hover:bg-sage-200 disabled:opacity-60"
              >
                {t(key)}
              </button>
            ))}
          </div>
          <p className="text-xs text-neutral-700 mt-3">{t('feedbackAnonymous')}</p>
        </>
      )}
      {(state === 'answered' || (state === 'sending' && comment) || (state === 'error' && comment)) && (
        <form onSubmit={sendComment}>
          <p className="font-semibold text-ink pr-10">{t('feedbackThanksAnswer')}</p>
          <label htmlFor={`feedback-comment-${kind}`} className="block text-sm text-neutral-700 mt-2">{t('feedbackCommentLabel')}</label>
          <textarea
            id={`feedback-comment-${kind}`}
            value={comment}
            maxLength={500}
            rows={2}
            onChange={(e) => setComment(e.target.value)}
            className="mt-1 w-full px-4 py-2 border border-neutral-400 rounded-2xl text-sm bg-ground text-ink focus:ring-2 focus:ring-terra focus:border-transparent"
          />
          <button
            type="submit"
            disabled={!comment.trim() || state === 'sending'}
            className="btn-wood carved mt-2 px-4 py-2 bg-terra-700 text-ground text-sm font-medium rounded-full hover:bg-terra-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {t('feedbackSend')}
          </button>
        </form>
      )}
      {state === 'thanks' && <p role="status" className="font-semibold text-ink">{t('feedbackThanks')}</p>}
      {state === 'error' && <p role="alert" className="text-sm text-danger-700 mt-2">{t('feedbackError')}</p>}
    </section>
  );
}
