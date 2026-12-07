// "Where we left off" and homepage Active Prayers: pure rules, fake data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findPlace, findPlaceInWeek } from '../../src/lib/progress.js';
import { activePrayerRequests } from '../../src/lib/prayerRequests.js';

const H = 'hunter', C = 'calista';
const week = (n, start, extra = {}) => ({ id: 'w' + n, title: 'Week ' + n, week_start: start, ...extra });
// Ten active weeks whose dates are all in the past, plus the retired week that shares a date with new Week 8.
const dates = ['2026-08-12', '2026-08-19', '2026-08-26', '2026-09-02', '2026-09-09', '2026-09-16', '2026-09-23', '2026-09-30', '2026-10-07', '2026-10-14'];
const weeks = [...dates.map((d, i) => week(i + 1, d)), week('old8', '2026-09-30', { archived_at: '2026-12-05T00:00:00Z' })];
const days = () => weeks.flatMap(w => [1, 2, 3, 4, 5].map(n => ({ id: `${w.id}d${n}`, devotional_id: w.id, day_number: n, photo_url: null, shared_memory: null })));
const both = id => [H, C].map(u => ({ day_id: id, user_id: u, status: 'submitted' }));
const one = (id, status = 'submitted') => [{ day_id: id, user_id: H, status }];
const at = p => `${p.week.id}d${p.dayNumber}`;

// The shape of the real progress on 2026-12-04: Week 6 finished (day 5 photo only), Week 7 started.
function realShape() {
  const d = days();
  for (const id of ['w6d5', 'w7d2']) d.find(x => x.id === id).photo_url = 'x.jpg';
  const answers = [...['w5d2', 'w5d3', 'w5d4', 'w5d5', 'w6d1', 'w6d2', 'w6d3', 'w6d4'].flatMap(both), ...one('w7d1', 'draft'), ...one('w7d2')];
  return { d, answers };
}

test('nothing done yet starts at the first day', () => {
  const p = findPlace(weeks, days());
  assert.equal(at(p), 'w1d1');
  assert.equal(p.started, false);
});

test('passed calendar dates do not skip ahead: stays where you left off', () => {
  const { d, answers } = realShape();
  assert.equal(at(findPlace(weeks, d, answers)), 'w7d2');
});

test('moves on once both have submitted, not after only one', () => {
  const { d, answers } = realShape();
  assert.equal(at(findPlace(weeks, d, [...answers, { day_id: 'w7d2', user_id: C, status: 'draft' }])), 'w7d2');
  assert.equal(at(findPlace(weeks, d, [...answers, { day_id: 'w7d2', user_id: C, status: 'submitted' }])), 'w7d3');
});

test('after Week 7 comes the new Week 8, never the retired week', () => {
  assert.equal(at(findPlace(weeks, days(), both('w7d5'))), 'w8d1');
  assert.equal(at(findPlace(weeks, days(), [...both('w7d5'), ...one('wold8d3')])), 'w8d1');
});

test('the last day stays put once everything is finished', () => {
  assert.equal(at(findPlace(weeks, days(), both('w10d5'))), 'w10d5');
});

test('a photo or memory counts as activity; a hidden album photo does not', () => {
  const d = days();
  d.find(x => x.id === 'w3d4').shared_memory = 'fake';
  assert.equal(at(findPlace(weeks, d)), 'w3d4');
  assert.equal(at(findPlace(weeks, d, [], [{ day_id: 'w9d1', removed_at: '2026-12-01' }])), 'w3d4');
  assert.equal(at(findPlace(weeks, d, [], [{ day_id: 'w4d1', removed_at: null }])), 'w4d1');
});

test('a single week overview continues inside that week', () => {
  const { d, answers } = realShape();
  assert.equal(findPlaceInWeek(weeks[6], d, answers).dayNumber, 2);
  assert.equal(findPlaceInWeek(weeks[4], d, answers).dayNumber, 5);
  const fresh = findPlaceInWeek(weeks[8], d, answers);
  assert.deepEqual([fresh.dayNumber, fresh.started], [1, false]);
});

const people = [{ id: H, display_name: 'Hunter' }, { id: C, display_name: 'Calista' }];
const row = (who, week_start, created_at, prayer_needs) => ({ submitted_by: who, week_start, created_at, prayer_needs });
const requests = rows => Object.fromEntries(activePrayerRequests(rows, people).map(r => [r.person.display_name, r]));

test('each person is shown with the request from their latest week', () => {
  const r = requests([
    row(H, '2026-11-23', '2026-11-23T10:00:00Z', 'older H'),
    row(H, '2026-11-30', '2026-11-30T10:00:00Z', 'newer H'),
    row(C, '2026-12-01', '2026-12-01T10:00:00Z', 'newer C'),    // saved under Tuesday by the old date bug
  ]);
  assert.equal(r.Hunter.request, 'newer H');
  assert.equal(r.Calista.request, 'newer C');
  assert.equal(r.Calista.week, '2026-11-30');
});

test('filling in a past week later does not replace the current request', () => {
  const r = requests([
    row(H, '2026-11-30', '2026-11-30T10:00:00Z', 'current'),
    row(H, '2026-11-16', '2026-12-04T10:00:00Z', 'backfilled'),
  ]);
  assert.equal(r.Hunter.request, 'current');
});

test('two rows in one week: the newer one counts', () => {
  const r = requests([
    row(H, '2026-11-30', '2026-11-30T10:00:00Z', 'first'),
    row(H, '2026-12-01', '2026-12-01T10:00:00Z', 'second'),
  ]);
  assert.equal(r.Hunter.request, 'second');
});

test('a blank latest check-in shows nothing, never an older request', () => {
  const r = requests([
    row(H, '2026-11-23', '2026-11-23T10:00:00Z', 'old request'),
    row(H, '2026-11-30', '2026-11-30T10:00:00Z', '   '),
  ]);
  assert.equal(r.Hunter.request, '');
  assert.equal(r.Hunter.week, '2026-11-30');
  assert.deepEqual([r.Calista.request, r.Calista.week], ['', null]);
});

// The shape of the real progress on 2026-12-05: a photo on Week 7 Day 3, Days 1 and 2 unfinished.
function onDayThree() {
  const d = days();
  for (const id of ['w7d2', 'w7d3']) d.find(x => x.id === id).photo_url = 'x.jpg';
  return { d, answers: [{ day_id: 'w7d1', user_id: C, status: 'draft' }, ...one('w7d2')] };
}

test('the current place is Week 7 Day 3', () => {
  const { d, answers } = onDayThree();
  assert.equal(at(findPlace(weeks, d, answers)), 'w7d3');
});

test('finishing earlier days later (answers, photos, memories) does not move the current place', () => {
  const { d, answers } = onDayThree();
  const later = [...answers, ...both('w7d1'), ...both('w7d2'), ...both('w6d5'), ...one('w4d2', 'draft')];
  d.find(x => x.id === 'w7d1').photo_url = 'new.jpg';
  d.find(x => x.id === 'w5d1').shared_memory = 'fake';
  assert.equal(at(findPlace(weeks, d, later, [{ day_id: 'w7d1', removed_at: null }, { day_id: 'w2d3', removed_at: null }])), 'w7d3');
});

test('Day 3 moves on only when both have submitted Day 3', () => {
  const { d, answers } = onDayThree();
  assert.equal(at(findPlace(weeks, d, [...answers, ...one('w7d3')])), 'w7d3');
  assert.equal(at(findPlace(weeks, d, [...answers, ...both('w7d3')])), 'w7d4');
});
