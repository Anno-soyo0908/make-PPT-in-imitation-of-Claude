import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeQaReport } from '../scripts/qa-report.mjs';

test('stack frames hide local paths and retain function, line and column', () => {
  const root = ['','private-fixture','hidden name (测试)'].join('/');
  const drive = 'Z:' + root;
  const paths = [
    root, drive, drive.replaceAll('/', '\\'), '\\\\' + 'hidden-host' + root.replaceAll('/', '\\'),
    'file://' + encodeURI(root), 'file:///' + encodeURI(drive), 'file://hidden-host' + root
  ];
  for (const location of paths) {
    const failure = 'Error: missing file\r\n    at render (' + location + '/deck.js:31:7)';
    const result = JSON.parse(serializeQaReport({ failure }));
    assert.equal(result.failure, 'Error: missing file\n    at render ([local-path]:31:7)');
  }
});

test('redaction also covers nested diagnostics and ANSI formatted messages', () => {
  const path = '/' + 'private-fixture/hidden directory/scene.js';
  const detail = "ENOENT: open '" + path + "' or " + path;
  const output = serializeQaReport({
    checks: [{ detail }], errors: ['\x1b[31m' + path + '\x1b[0m'], warnings: [detail]
  });
  assert.doesNotMatch(output, /hidden|private-fixture|scene\.js/);
  assert.match(JSON.parse(output).checks[0].detail, /ENOENT/);
});

test('normal QA metadata, relative videos and runtime frames stay useful', () => {
  const report = {
    status: 'failed', video: 'video/recording.webm', checks: [{ passed: false }],
    failure: 'TypeError: invalid input\n    at node:internal/process/task_queues:95:5',
    networkAttempts: ['https://example.com/assets/icon.png'], elapsedSeconds: 2
  };
  assert.deepEqual(JSON.parse(serializeQaReport(report)), report);
});
