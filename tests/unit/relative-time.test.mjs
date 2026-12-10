import { test } from 'node:test';
import assert from 'node:assert/strict';

import { relativeTime } from '../../skills/using-heirloom/dashboard/static/time.js';

const NOW = Date.parse('2026-12-10T12:00:00Z');
/** @param {number} ms */
const ago = (ms) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

test('relativeTime: under a minute either way is 방금', () => {
  assert.equal(relativeTime(ago(0), NOW), '방금');
  assert.equal(relativeTime(ago(59_000), NOW), '방금');
  assert.equal(relativeTime(ago(-30_000), NOW), '방금', 'a clock a little ahead');
});

test('relativeTime: the largest whole unit, rounded down', () => {
  assert.equal(relativeTime(ago(MIN), NOW), '1분 전');
  assert.equal(relativeTime(ago(59 * MIN), NOW), '59분 전');
  assert.equal(relativeTime(ago(3 * HOUR + 59 * MIN), NOW), '3시간 전');
  assert.equal(relativeTime(ago(DAY + HOUR), NOW), '1일 전');
  assert.equal(relativeTime(ago(6 * DAY), NOW), '6일 전');
  assert.equal(relativeTime(ago(29 * DAY), NOW), '29일 전');
  assert.equal(relativeTime(ago(65 * DAY), NOW), '2개월 전');
  assert.equal(relativeTime(ago(400 * DAY), NOW), '1년 전');
});

test('relativeTime: a time ahead of the clock says 후', () => {
  assert.equal(relativeTime(ago(-5 * MIN), NOW), '5분 후');
});

test('relativeTime: no or unreadable time is 알 수 없음', () => {
  assert.equal(relativeTime(null, NOW), '알 수 없음');
  assert.equal(relativeTime(undefined, NOW), '알 수 없음');
  assert.equal(relativeTime('not a date', NOW), '알 수 없음');
});
