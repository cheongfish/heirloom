import { test } from 'node:test';
import assert from 'node:assert/strict';

import { webHref } from '../../skills/using-heirloom/dashboard/static/links.js';

test('webHref: http and https links pass', () => {
  assert.equal(webHref('https://github.com/o/r/pull/12'), 'https://github.com/o/r/pull/12');
  assert.equal(webHref('http://gitlab.example.com/g/p/-/merge_requests/3'), 'http://gitlab.example.com/g/p/-/merge_requests/3');
});

test('webHref: any other scheme, a relative path or a non-string is not a link', () => {
  for (const value of ['file:///etc/passwd', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'ms-settings:', 'vscode://file/x', 'data:text/html,x', '/r/x', 'github.com/o/r', '', null, undefined, 42]) {
    assert.equal(webHref(value), null, String(value));
  }
});
