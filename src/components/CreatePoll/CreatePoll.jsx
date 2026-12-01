import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { createPoll, MAX_POLL_DATES } from '../../utils/pollHelpers';
import { generateDateRange } from '../../utils/dateHelpers';
import { rememberPoll } from '../../utils/myPolls';
import { rememberPollForUser } from '../../utils/userPolls';
import { diceRoll } from '../../utils/diceRoll';
import MyPolls from './MyPolls';
import DatePicker from '../shared/DatePicker';
import { useTranslation } from '../../i18n/useTranslation';
import { useAuth } from '../../auth/useAuth';
import Ivy from '../../ivy/Ivy';

function CreatePoll() {
  const { t, dateLocale } = useTranslation();
  const { user, ensureGuest, transferStarted } = useAuth();
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [minPlayers, setMinPlayers] = useState('');
  const [maxPlayers, setMaxPlayers] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const confettiIntervalRef = useRef(null);

  // Stop the fireworks (and the delayed navigation) if the user
  // leaves the page before the animation finishes
  useEffect(() => {
    return () => {
      if (confettiIntervalRef.current) {
        clearInterval(confettiIntervalRef.current);
      }
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Validation
    if (!title.trim()) {
      setError(t('errTitleRequired'));
      return;
    }

    if (!startDate || !endDate) {
      setError(t('errDatesRequired'));
      return;
    }

    if (new Date(startDate) > new Date(endDate)) {
      setError(t('errDateOrder'));
      return;
    }

    let deadlineDate = null;
    if (deadline) {
      deadlineDate = new Date(deadline);
      if (isNaN(deadlineDate.getTime()) || deadlineDate.getTime() <= Date.now()) {
        setError(t('errDeadlineFuture'));
        return;
      }
    }

    const parsePlayers = (value) => (value === '' ? null : parseInt(value, 10));
    const min = parsePlayers(minPlayers);
    const max = parsePlayers(maxPlayers);
    const invalidBound = (v) => v !== null && (!Number.isInteger(v) || v < 1 || v > 99);
    if (invalidBound(min) || invalidBound(max)) {
      setError(t('errPlayersRange'));
      return;
    }
    if (min !== null && max !== null && max < min) {
      setError(t('errMaxBelowMin'));
      return;
    }

    setLoading(true);

    try {
      // Generate array of dates
      const dates = generateDateRange(startDate, endDate);

      if (dates.length === 0) {
        setError(t('errNoDates'));
        setLoading(false);
        return;
      }

      if (dates.length > MAX_POLL_DATES) {
        setError(t('errTooManyDatesRange', { count: dates.length, max: MAX_POLL_DATES }));
        setLoading(false);
        return;
      }

      // Create poll in Firebase (a signed-in creator owns it from
      // the start; anonymous creators can claim ownership later)
      const creator = await ensureGuest();
      const { pollId, creatorToken } = await createPoll(title, dates, {
        deadline: deadlineDate,
        minPlayers: min,
        maxPlayers: max,
        ownerUid: creator.uid
      });

      // Remember that this browser created the poll, unlocking the
      // creator tools on the poll page
      try {
        if (creatorToken) localStorage.setItem(`creatorToken:${pollId}`, creatorToken);
      } catch (storageErr) {
        console.error('Could not persist creator token:', storageErr);
      }

      // Add it to this browser's poll list on the homepage, and to
      // the account's cloud list when signed in
      rememberPoll({ id: pollId, title: title.trim(), createdByMe: true });
      if (user?.uid) {
        rememberPollForUser(user.uid, { id: pollId, title: title.trim(), createdByMe: true });
      }

      // 🎲 Rolling-dice celebration for creating a poll!
      const duration = 1500;
      const animationEnd = Date.now() + duration;

      function randomInRange(min, max) {
        return Math.random() * (max - min) + min;
      }

      confettiIntervalRef.current = setInterval(function() {
        const timeLeft = animationEnd - Date.now();

        if (timeLeft <= 0) {
          clearInterval(confettiIntervalRef.current);
          confettiIntervalRef.current = null;
          // Navigate to the poll page after the dice settle
          navigate(`/poll/${pollId}`);
          return;
        }

        diceRoll({
          count: 5,
          origin: { x: randomInRange(0.1, 0.3), y: randomInRange(0.1, 0.5) }
        });
        diceRoll({
          count: 5,
          origin: { x: randomInRange(0.7, 0.9), y: randomInRange(0.1, 0.5) }
        });
      }, 250);
    } catch (err) {
      console.error('Error creating poll:', err);
      setError(t('errCreateFailed'));
      setLoading(false);
    }
  };

  return (
    <>
    <div className="relative bg-surface rounded-lg shadow-md p-6 max-w-2xl mx-auto">
      <Ivy piece="corner-c" corner="tr" />
      <h2 className="text-2xl font-bold text-ink mb-6">
        {t('createTitle')}
      </h2>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Title Input */}
        <div>
          <label htmlFor="title" className="block text-sm font-medium text-neutral-800 mb-2">
            {t('pollTitleLabel')}
          </label>
          <input
            type="text"
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('pollTitlePlaceholder')}
            maxLength={100}
            className="w-full px-4 py-2 border border-neutral-400 rounded-full focus:ring-2 focus:ring-terra focus:border-transparent"
            disabled={loading || transferStarted}
          />
        </div>

        {/* Date Range */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="startDate" className="block text-sm font-medium text-neutral-800 mb-2">
              {t('startDate')}
            </label>
            <DatePicker
              id="startDate"
              value={startDate}
              onChange={setStartDate}
              rangeFrom={startDate}
              rangeTo={endDate}
              className="px-4 py-2 border border-neutral-400 rounded-full focus:ring-2 focus:ring-terra focus:border-transparent"
              disabled={loading || transferStarted}
            />
          </div>

          <div>
            <label htmlFor="endDate" className="block text-sm font-medium text-neutral-800 mb-2">
              {t('endDate')}
            </label>
            <DatePicker
              id="endDate"
              value={endDate}
              min={startDate || undefined}
              onChange={setEndDate}
              rangeFrom={startDate}
              rangeTo={endDate}
              className="px-4 py-2 border border-neutral-400 rounded-full focus:ring-2 focus:ring-terra focus:border-transparent"
              disabled={loading || transferStarted}
            />
          </div>
        </div>

        {/* Live range preview: shows exactly which dates the poll
            will offer, so a mistyped end date (e.g. a cross-month
            range silently collapsing) is caught before creation */}
        {startDate && endDate && (() => {
          const preview = generateDateRange(startDate, endDate);
          if (preview.length === 0) {
            return (
              <p className="text-xs text-danger-600 font-medium">
                {t('errDateOrder')}
              </p>
            );
          }
          const fmt = (d) => format(parseISO(d), t('rangePreviewFormat'), { locale: dateLocale });
          const tooMany = preview.length > MAX_POLL_DATES;
          return (
            <p className={`text-xs ${tooMany ? 'text-danger-600 font-medium' : 'text-sage-800 bg-sage-100 rounded-full px-3 py-1.5 inline-block'}`}>
              {tooMany
                ? t('errTooManyDatesRange', { count: preview.length, max: MAX_POLL_DATES })
                : `📅 ${t('rangePreview', {
                    count: preview.length,
                    from: fmt(preview[0]),
                    to: fmt(preview[preview.length - 1])
                  })}`}
            </p>
          );
        })()}

        {/* Optional Voting Deadline */}
        <div>
          <label htmlFor="deadline" className="block text-sm font-medium text-neutral-800 mb-2">
            {t('votingDeadlineLabel')} <span className="text-neutral-500 font-normal">{t('optional')}</span>
          </label>
          <DatePicker
            mode="datetime"
            id="deadline"
            value={deadline}
            onChange={setDeadline}
            min={format(new Date(), 'yyyy-MM-dd')}
            clearable
            className="px-4 py-2 border border-neutral-400 rounded-full focus:ring-2 focus:ring-terra focus:border-transparent"
            disabled={loading || transferStarted}
          />
          <p className="mt-1 text-xs text-neutral-600">
            {t('deadlineHelp')}
          </p>
        </div>

        {/* Optional Player Capacity */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="minPlayers" className="block text-sm font-medium text-neutral-800 mb-2">
              {t('minPlayersLabel')} <span className="text-neutral-500 font-normal">{t('optional')}</span>
            </label>
            <input
              type="number"
              id="minPlayers"
              min={1}
              max={99}
              value={minPlayers}
              onChange={(e) => setMinPlayers(e.target.value)}
              placeholder={t('minPlayersPlaceholder')}
              className="w-full px-4 py-2 border border-neutral-400 rounded-full focus:ring-2 focus:ring-terra focus:border-transparent"
              disabled={loading || transferStarted}
            />
          </div>
          <div>
            <label htmlFor="maxPlayers" className="block text-sm font-medium text-neutral-800 mb-2">
              {t('maxPlayersLabel')} <span className="text-neutral-500 font-normal">{t('optional')}</span>
            </label>
            <input
              type="number"
              id="maxPlayers"
              min={1}
              max={99}
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(e.target.value)}
              placeholder={t('maxPlayersPlaceholder')}
              className="w-full px-4 py-2 border border-neutral-400 rounded-full focus:ring-2 focus:ring-terra focus:border-transparent"
              disabled={loading || transferStarted}
            />
          </div>
        </div>
        <p className="-mt-4 text-xs text-neutral-600">
          {t('capacityHelp')}
        </p>

        {/* Error Message */}
        {error && (
          <div className="bg-danger-100 border border-danger-200 text-danger-700 px-4 py-3 rounded-md">
            {error}
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading || transferStarted}
          className="btn-wood carved w-full bg-terra-700 text-ground font-medium py-3 px-4 rounded-full hover:bg-terra-800 focus:outline-none focus:ring-2 focus:ring-terra focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? t('creatingPoll') : t('createPoll')}
        </button>
      </form>

      {/* Instructions */}
      <div className="mt-6 p-4 bg-terra-100 rounded-md">
        <h3 className="text-sm font-medium text-terra-900 mb-2">{t('howItWorks')}</h3>
        <ul className="text-sm text-terra-700 space-y-1 list-disc list-inside">
          <li>{t('howItWorks1')}</li>
          <li>{t('howItWorks2')}</li>
          <li>{t('howItWorks3')}</li>
          <li>{t('howItWorks4')}</li>
          <li>{t('howItWorks5')}</li>
        </ul>
      </div>
    </div>

    {/* Polls created or visited in this browser */}
    <MyPolls />
    </>
  );
}

export default CreatePoll;
