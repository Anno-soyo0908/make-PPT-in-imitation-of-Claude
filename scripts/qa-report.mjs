import { stripVTControlCharacters } from 'node:util';

// Paths can contain spaces, quotes and parentheses. Hide the rest of that
// line instead of guessing where a path ends. Keep stack line/column numbers.
const localPath = /file:(?:[\\/]|%2f)|(?<![a-z0-9])[a-z]:[\\/]|\\\\|(?<![\w./])(?<!https?:|wss?:)\/(?!\s|$)/i;

function redactLine(line) {
  const match = localPath.exec(line);
  if (!match) return line;
  const prefix = line.slice(0, match.index);
  const position = line.match(/:\d+(?::\d+)?(?=\)?\s*$)/)?.[0] ?? '';
  return prefix + '[local-path]' + position + (prefix.endsWith('(') ? ')' : '');
}

// Apply at the JSON boundary so duplicated errors in checks, page events
// and warnings receive the same protection as the top-level failure.
export function serializeQaReport(report) {
  return JSON.stringify(report, (_key, value) => {
    if (typeof value !== 'string') return value;
    return stripVTControlCharacters(value).split(/\r\n?|\n/).map(redactLine).join('\n');
  }, 2) + '\n';
}
