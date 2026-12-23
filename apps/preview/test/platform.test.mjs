import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createBrowserSaveAdapter } from '../public/platform.js';

test('browser save adapter creates same-origin attachment links without tokens or native claims', () => {
  const job = randomUUID();
  for (const nativeDownload of [true, false]) {
    const adapter = createBrowserSaveAdapter({
      createElement: () => (nativeDownload ? { download: '' } : {}),
    });
    const link = adapter.configureLink({}, job);
    assert.equal(link.href, `/preview-api/assets/${job}`);
    assert.equal(link.download, nativeDownload ? `udm-${job}.mp4` : undefined);
    assert.equal(
      adapter.capabilities.save,
      nativeDownload ? 'browser-download' : 'server-attachment',
    );
    assert.equal(adapter.capabilities.nativeBackgroundTransfer, false);
    assert.equal(adapter.capabilities.offlineDownload, false);
    for (const bad of ['https://evil.example', '../assets', `${job}?token=secret`, undefined]) {
      assert.throws(() => adapter.configureLink({}, bad));
    }
  }
});
