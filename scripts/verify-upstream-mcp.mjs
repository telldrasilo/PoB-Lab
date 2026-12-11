// Run from the prepared pinned public upstream checkout, as in smoke-headless.ps1.
// Its smoke validates an English thousands separator in localized output.
// Keep the upstream tree pristine and check the actual numerical gain instead.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const smoke = pathToFileURL(resolve('tests/smoke/mcp.mjs'));
const source = (await readFile(smoke, 'utf8')).replaceAll('\r\n', '\n');
const digest = createHash('sha256').update(source).digest('hex');
if (digest !== 'fe4792d57bfbc761c6b59122f3c713564912a9e9de8649e0fae4cd8e8ac79a55')
  throw new Error('UPSTREAM_MCP_SMOKE_SOURCE_MISMATCH');

function hasLifeGain(text) {
  const group = Intl.NumberFormat().formatToParts(10000).find(part => part.type === 'group')?.value;
  const row = text.split(/\r?\n/).map(line => line.trim()).find(line => line.startsWith('Life: '));
  if (!row) return false;
  const match = /^Life: (.+?) → (.+?) {2}\+(.+?)(?:\s+\(.*\))?$/.exec(row);
  if (!match) return false;
  const numbers = match.slice(1).map(field => {
    const raw = group ? field.replaceAll(group, '') : field;
    return /^\d+$/.test(raw) ? Number(raw) : NaN;
  });
  const [before, after, delta] = numbers;
  return numbers.every(Number.isSafeInteger) && before > 0 && delta > 0 && after - before === delta;
}

const original = String.raw`/Life: [\d,]+ → [\d,]+ {2}\+/.test(simulatedText)`;
const adapted = source
  .replace(original, '(' + hasLifeGain.toString() + ')(simulatedText)')
  .replace("'./mcpClient.mjs'", JSON.stringify(new URL('./mcpClient.mjs', smoke).href))
  .replace("'./pobSource.mjs'", JSON.stringify(new URL('./pobSource.mjs', smoke).href));
await import('data:text/javascript;base64,' + Buffer.from(adapted).toString('base64'));
