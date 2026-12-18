import { afterEach, describe, expect, it, vi } from 'vitest';
import { maskPageview, startAnalytics } from './analytics';

describe('maskPageview', () => {
  const view = url => maskPageview({ type: 'pageview', url });
  it('reduces poll links to the route', () => {
    expect(view('https://app.meepletime.today/poll/v2_abcDEF123456789x')).toEqual({ type: 'pageview', url: 'https://app.meepletime.today/poll/[id]' });
    expect(view('https://app.meepletime.today/poll/RjwDCzmNa8/')).toMatchObject({ url: 'https://app.meepletime.today/poll/[id]/' });
  });
  it('drops query strings and fragments, including email sign-in codes', () => {
    expect(view('https://app.meepletime.today/?apiKey=k&oobCode=secret&mode=signIn&lang=pl#x').url).toBe('https://app.meepletime.today/');
    expect(view('https://app.meepletime.today/poll/abc?oobCode=secret').url).toBe('https://app.meepletime.today/poll/[id]');
  });
  it('keeps other pages and never counts the private stats page', () => {
    expect(view('https://app.meepletime.today/privacy').url).toBe('https://app.meepletime.today/privacy');
    expect(view('https://app.meepletime.today/stats')).toBeNull();
    expect(view('not a url')).toBeNull();
  });
});

describe('startAnalytics', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('does nothing outside the production host', () => {
    const appendChild = vi.fn();
    vi.stubGlobal('window', { location: { hostname: 'localhost' } });
    vi.stubGlobal('document', { head: { appendChild }, querySelector: () => null, createElement: () => ({ }) });
    startAnalytics();
    expect(appendChild).not.toHaveBeenCalled();
  });
  it('also counts the old address while it still serves polls', () => {
    const appendChild = vi.fn();
    vi.stubGlobal('window', { location: { hostname: 'app.meppletime.today' } });
    vi.stubGlobal('document', { head: { appendChild }, querySelector: () => null, createElement: () => ({}) });
    startAnalytics();
    expect(appendChild).toHaveBeenCalledTimes(1);
  });
  it('registers the mask before loading the script on the production host', () => {
    const appendChild = vi.fn();
    const win = { location: { hostname: 'app.meepletime.today' } };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { head: { appendChild }, querySelector: () => null, createElement: () => ({}) });
    startAnalytics();
    expect(win.vaq).toEqual([['beforeSend', maskPageview]]);
    expect(appendChild).toHaveBeenCalledWith({ src: '/_vercel/insights/script.js', defer: true });
  });
});
