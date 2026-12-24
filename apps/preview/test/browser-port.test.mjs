import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import { createOwnedBrowser, DYNAMIC_DEMO_URL } from '@udm/browser-engine';
import { createMediaService } from '../src/media.mjs';

const operation = () => ({
  operationId: randomUUID(),
  startedAt: new Date().toISOString(),
  deadlineAt: new Date(Date.now() + 3000).toISOString(),
});

test('private browser protocol is bounded, owned-page only and fails on malformed frames', async () => {
  for (const mode of ['success', 'malformed', 'transient', 'timeout']) {
    const malformed = mode === 'malformed';
    let transient = mode === 'transient';
    const methods = [];
    const diagnostics = [];
    const media = createMediaService(
      { browserExecutable: process.execPath },
      {
        createBrowser(options) {
          return createOwnedBrowser({
            ...options,
            diagnostic: (code) => diagnostics.push(code),
            launch(_exe, args, spawnOptions) {
              assert.ok(args.includes('--remote-debugging-pipe'));
              assert.ok(!args.some((a) => /no-sandbox|remote-debugging-port/.test(a)));
              assert.equal(spawnOptions.shell, false);
              assert.equal(spawnOptions.stdio.length, 5);
              const child = new EventEmitter();
              const output = new PassThrough();
              const input = new Writable({
                write(chunk, _encoding, callback) {
                  const command = JSON.parse(chunk.toString().slice(0, -1));
                  methods.push(command.method);
                  callback();
                  if (command.method === 'Browser.close' || mode === 'timeout') return;
                  let result = {};
                  if (command.method === 'Target.createTarget') {
                    assert.match(command.params.url, /^data:text\/html;base64,/);
                    const document = Buffer.from(
                      command.params.url.split(',')[1],
                      'base64',
                    ).toString('utf8');
                    assert.match(document, /Content-Security-Policy/);
                    assert.match(document, /udm-ready/);
                    result = { targetId: 'owned' };
                  }
                  if (command.method === 'Target.attachToTarget') result = { sessionId: 'scope' };
                  if (command.method === 'DOM.getDocument') result = { root: { nodeId: 1 } };
                  if (command.method === 'DOM.querySelector' && transient) {
                    transient = false;
                    output.write(
                      `${JSON.stringify({ id: command.id, error: { code: -32000 } })}\0`,
                    );
                    return;
                  }
                  if (command.method === 'DOM.querySelector') {
                    assert.equal(command.params.selector, '#udm-ready');
                    result = { nodeId: 2 };
                  }
                  if (command.method === 'DOM.getOuterHTML') {
                    const data = ['480p', '720p', '1080p'].map((id) => ({
                      id,
                      source: `https://demo.udm.example/media/${id}.mp4`,
                    }));
                    result = {
                      outerHTML: `<pre id="udm-ready">${Buffer.from(JSON.stringify(data)).toString('base64')}</pre>`,
                    };
                  }
                  const frame = malformed
                    ? 'bad\0'
                    : `${JSON.stringify({ id: command.id, result })}\0`;
                  output.write(frame.slice(0, 3));
                  output.write(frame.slice(3));
                },
              });
              child.stdio = [null, null, new PassThrough(), input, output];
              child.stderr = child.stdio[2];
              child.kill = () => true;
              return child;
            },
          });
        },
      },
    );
    const context = operation();
    if (mode === 'timeout') context.deadlineAt = new Date(Date.now() + 150).toISOString();
    const result = await media.inspect(DYNAMIC_DEMO_URL, context, new AbortController().signal);
    if (mode === 'timeout') {
      assert.equal(result.ok, false);
      assert.ok(
        diagnostics.some((code) => ['BROWSER_TIMEOUT_START', 'BROWSER_REVOKED'].includes(code)),
      );
      assert.deepEqual(methods, ['Browser.getVersion']);
      continue;
    }
    if (malformed) {
      assert.equal(result.ok, false);
      assert.deepEqual(diagnostics, ['BROWSER_PROTOCOL_INVALID']);
    } else {
      assert.ok(result.ok);
      assert.deepEqual(
        result.value.formats.map((f) => f.height),
        [480, 720, 1080],
      );
      assert.deepEqual(methods, [
        'Browser.getVersion',
        'Target.createTarget',
        'Target.attachToTarget',
        'DOM.getDocument',
        'DOM.querySelector',
        ...(mode === 'transient' ? ['DOM.getDocument', 'DOM.querySelector'] : []),
        'DOM.getOuterHTML',
        'Browser.close',
      ]);
      assert.deepEqual(diagnostics, []);
    }
  }
});
