// The outside Bible service may be slow, broken or silent. A lookup must always finish and never throw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getPassage, getVerseOfTheDay, BIBLE_TIMEOUT_MS } from '../../src/lib/bible.js';

const reply = body => ({ ok: true, json: async () => body });
const untilAborted = signal => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted'))));
const withFetch = async (fake, run) => { const real = globalThis.fetch; globalThis.fetch = fake; try { return await run(); } finally { globalThis.fetch = real; } };
const timed = async run => { const t = Date.now(); const value = await run(); return { value, ms: Date.now() - t }; };

test('the time limit is short', () => assert.ok(BIBLE_TIMEOUT_MS <= 6000));

test('a normal reply is returned', async () => {
  const p = await withFetch(async () => reply({ reference: 'John 3:16', text: ' For God so loved \n', verses: [{ verse: 16, text: 'For God so loved' }] }), () => getPassage('John 3:16 (KJV) — "x"'));
  assert.equal(p.text, 'For God so loved');
  assert.equal(p.verses[0].n, 16);
});

test('a service that never answers is abandoned at the time limit', async () => {
  const { value, ms } = await timed(() => withFetch((url, { signal }) => untilAborted(signal), () => getPassage('John 1:1')));
  assert.equal(value, null);
  assert.ok(ms >= BIBLE_TIMEOUT_MS - 100 && ms < BIBLE_TIMEOUT_MS + 1500, String(ms));
});

test('a reply that stalls halfway is abandoned too', async () => {
  const { value, ms } = await timed(() => withFetch(async (url, { signal }) => ({ ok: true, json: () => untilAborted(signal) }), () => getPassage('John 1:2')));
  assert.equal(value, null);
  assert.ok(ms < BIBLE_TIMEOUT_MS + 1500, String(ms));
});

test('errors, refusals and empty replies all give no passage, without throwing', async () => {
  for (const fake of [async () => { throw new Error('offline'); }, async () => ({ ok: false, status: 429 }), async () => reply({}), async () => ({ ok: true, json: async () => { throw new Error('not json'); } })])
    assert.equal(await withFetch(fake, () => getPassage('John 1:3')), null);
});

test('verse of the day shows a plain message when the service fails', async () => {
  const v = await withFetch(async () => { throw new Error('offline'); }, () => getVerseOfTheDay());
  assert.equal(v.text, 'Could not load verse text right now.');
  assert.ok(v.reference);
});
