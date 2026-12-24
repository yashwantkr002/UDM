import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { createOwnedBrowser } from '@udm/browser-engine';
import { createMediaService, DYNAMIC_DEMO_URL } from '../src/media.mjs';

test('real Chromium executes only the bundled dynamic script and returns verified source options', {
  timeout: 50000,
}, async () => {
  const executable = process.env.UDM_BROWSER_EXECUTABLE;
  assert.ok(executable, 'UDM_BROWSER_EXECUTABLE must identify an installed supported browser');
  const codes = [];
  const media = createMediaService(
    { browserExecutable: executable },
    {
      createBrowser(options) {
        return createOwnedBrowser({ ...options, diagnostic: (code) => codes.push(code) });
      },
    },
  );
  const result = await media.inspect(
    DYNAMIC_DEMO_URL,
    {
      operationId: randomUUID(),
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 40000).toISOString(),
    },
    new AbortController().signal,
  );
  assert.ok(result.ok, [result.error?.code, ...codes].filter(Boolean).join(': '));
  assert.deepEqual(
    result.value.formats.map((f) => f.height),
    [480, 720, 1080],
  );
});
