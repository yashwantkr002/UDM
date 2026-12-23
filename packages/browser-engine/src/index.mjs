import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { ok } from '@udm/contracts';
import { extractionFailure } from '@udm/core';

export const DYNAMIC_DEMO_URL = 'https://demo.udm.example/dynamic/sample';
// No remote document or user script is ever executed. Only this project-owned
// page can be handed to Chromium. Real site navigation needs an egress sandbox.
const html =
  '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; connect-src \'none\'"><main id="udm-player"></main><script>const node=document.createElement("pre");node.id="udm-ready";node.textContent=btoa(JSON.stringify(["480p","720p","1080p"].map(id=>({id,source:"https://demo.udm.example/media/"+id+".mp4"}))));document.querySelector("main").append(node);</script>';
const denied = () => extractionFailure('BROWSER_UNAVAILABLE');
function browserEnv() {
  // Never inherit application identities, encrypted-source keys or DB/queue credentials.
  const env = {};
  const allowed = new Set([
    'PATH',
    'SYSTEMROOT',
    'WINDIR',
    'SYSTEMDRIVE',
    'PROGRAMFILES',
    'PROGRAMFILES(X86)',
    'USERPROFILE',
    'LOCALAPPDATA',
    'APPDATA',
    'HOME',
    'TEMP',
    'TMP',
    'TMPDIR',
    'LANG',
    'LC_ALL',
    'DISPLAY',
    'WAYLAND_DISPLAY',
    'XDG_RUNTIME_DIR',
    'DBUS_SESSION_BUS_ADDRESS',
  ]);
  for (const [key, value] of Object.entries(process.env))
    if (allowed.has(key.toUpperCase())) env[key] = value;
  return env;
}
export function createOwnedBrowser({
  executable,
  operation,
  signal,
  guard,
  diagnostic,
  launch = spawn,
}) {
  let closed = false;
  let child;
  let used = false;
  let cancelPending;
  // Trusted qualification hook: fixed classifications only, never raw browser logs.
  const report = (code) => {
    try {
      diagnostic?.(code);
    } catch {}
  };
  const abort = () => {
    closed = true;
    cancelPending?.('BROWSER_REVOKED');
    child?.kill();
    child?.stdio[3]?.destroy();
    child?.stdio[4]?.destroy();
    child?.stderr?.destroy();
  };
  const live = () => !closed && !signal.aborted && Date.now() < Date.parse(operation.deadlineAt);
  guard.onClose(abort);
  return Object.freeze({
    revoke: abort,
    async withSession(callback) {
      if (used || !live() || typeof executable !== 'string' || !isAbsolute(executable))
        return denied();
      used = true;
      let directory;
      let observation;
      let navigated = false;
      try {
        directory = await mkdtemp(join(tmpdir(), 'udm-browser-'));
        if (!live()) return denied();
        const navigate = async (url) => {
          if (navigated || !live() || url !== DYNAMIC_DEMO_URL) return denied();
          navigated = true;
          // Hosted Linux Chromium cold start occasionally exceeds twelve seconds.
          // Still bounded by the operation deadline and a fixed 30-second maximum.
          const ms = Math.min(30000, Date.parse(operation.deadlineAt) - Date.now());
          if (ms <= 0) return denied();
          try {
            observation = await new Promise((resolve, reject) => {
              let stderr = '';
              let pending = '';
              let bytes = 0;
              let done = false;
              let phase = 'START';
              let id = 0;
              const requests = new Map();
              const fail = (code) => {
                if (done) return;
                done = true;
                cancelPending = undefined;
                clearTimeout(timer);
                report(code);
                for (const request of requests.values()) request.reject(new Error(code));
                requests.clear();
                child?.kill();
                child?.stdio[3]?.destroy();
                child?.stdio[4]?.destroy();
                child?.stderr?.destroy();
                reject(new Error(code));
              };
              const timer = setTimeout(
                () =>
                  fail(
                    /No usable sandbox|Failed to move to new namespace|SUID sandbox/i.test(stderr)
                      ? 'SANDBOX_UNAVAILABLE'
                      : `BROWSER_TIMEOUT_${phase}`,
                  ),
                ms,
              );
              cancelPending = fail;
              // Private debugging pipes only (no TCP listener). Never expose
              // arbitrary protocol commands or evaluated JavaScript to extractors.
              child = launch(
                executable,
                [
                  '--headless',
                  '--disable-gpu',
                  '--disable-dev-shm-usage',
                  '--disable-default-apps',
                  '--disable-background-networking',
                  '--disable-component-update',
                  '--disable-sync',
                  '--no-first-run',
                  '--no-default-browser-check',
                  '--disable-extensions',
                  '--disable-features=MediaRouter,OptimizationHints,Translate',
                  '--proxy-server=http://127.0.0.1:1',
                  '--proxy-bypass-list=<-loopback>',
                  '--host-resolver-rules=MAP * ~NOTFOUND',
                  `--user-data-dir=${join(directory, 'profile')}`,
                  '--remote-debugging-pipe',
                  'about:blank',
                ],
                {
                  stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
                  windowsHide: true,
                  shell: false,
                  env: browserEnv(),
                },
              );
              signal.addEventListener('abort', abort, { once: true });
              const input = child.stdio[3];
              const output = child.stdio[4];
              const command = (method, params = {}, sessionId) =>
                new Promise((accept, decline) => {
                  if (done || !live() || ++id > 64) {
                    decline(new Error('Browser command limit'));
                    return;
                  }
                  requests.set(id, { resolve: accept, reject: decline, method });
                  input.write(
                    `${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`,
                    (error) => {
                      if (error) fail('BROWSER_PIPE_WRITE_FAILED');
                    },
                  );
                });
              output.setEncoding('utf8');
              output.on('data', (chunk) => {
                bytes += Buffer.byteLength(chunk);
                if (bytes > 1024 * 1024 || pending.length + chunk.length > 65536) {
                  fail('BROWSER_OUTPUT_LIMIT');
                  return;
                }
                pending += chunk;
                while (true) {
                  const end = pending.indexOf('\0');
                  if (end === -1) break;
                  const frame = pending.slice(0, end);
                  pending = pending.slice(end + 1);
                  try {
                    const message = JSON.parse(frame);
                    const request = requests.get(message?.id);
                    if (!request) continue;
                    requests.delete(message.id);
                    if (message.error) request.reject(new Error(request.method));
                    else request.resolve(message.result);
                  } catch {
                    fail('BROWSER_PROTOCOL_INVALID');
                    return;
                  }
                }
              });
              input.on('error', () => fail('BROWSER_PIPE_WRITE_FAILED'));
              output.on('error', () => fail('BROWSER_PIPE_READ_FAILED'));
              child.stderr.on('data', (chunk) => {
                if (stderr.length < 8192)
                  stderr += chunk.toString('utf8').slice(0, 8192 - stderr.length);
              });
              child.once('error', () => fail('BROWSER_SPAWN_FAILED'));
              child.once('exit', () =>
                fail(
                  /No usable sandbox|Failed to move to new namespace|SUID sandbox/i.test(stderr)
                    ? 'SANDBOX_UNAVAILABLE'
                    : `BROWSER_EXIT_${phase}`,
                ),
              );
              (async () => {
                try {
                  await command('Browser.getVersion');
                  phase = 'TARGET';
                  // Use an inert, self-contained owned document rather than waiting
                  // for operating-system file navigation or a network resource.
                  const { targetId } = await command('Target.createTarget', {
                    url: `data:text/html;base64,${Buffer.from(html).toString('base64')}`,
                  });
                  const { sessionId } = await command('Target.attachToTarget', {
                    targetId,
                    flatten: true,
                  });
                  phase = 'OBSERVATION';
                  // DOM commands, not arbitrary script evaluation. A single
                  // fixed selector identifies the project-owned readiness marker.
                  for (let attempt = 0; attempt < 15; attempt++) {
                    if (done || !live()) throw new Error('Browser revoked');
                    try {
                      const { root } = await command('DOM.getDocument', { depth: 0 }, sessionId);
                      const { nodeId } = await command(
                        'DOM.querySelector',
                        { nodeId: root.nodeId, selector: '#udm-ready' },
                        sessionId,
                      );
                      if (nodeId) {
                        const { outerHTML } = await command(
                          'DOM.getOuterHTML',
                          { nodeId },
                          sessionId,
                        );
                        const payload =
                          /^<pre id="udm-ready">([A-Za-z0-9+/=]{1,8192})<\/pre>$/.exec(
                            outerHTML,
                          )?.[1];
                        if (!payload || !live()) throw new Error('INVALID_OWNED_OBSERVATION');
                        input.write(`${JSON.stringify({ id: ++id, method: 'Browser.close' })}\0`);
                        done = true;
                        cancelPending = undefined;
                        clearTimeout(timer);
                        resolve(Buffer.from(payload, 'base64').toString('utf8'));
                        return;
                      }
                    } catch (error) {
                      // A new data document can replace the initial document/node
                      // between read-only DOM commands. Retry only these exact
                      // probe commands, never navigation or an invalid payload.
                      if (
                        done ||
                        !live() ||
                        !['DOM.getDocument', 'DOM.querySelector', 'DOM.getOuterHTML'].includes(
                          error.message,
                        )
                      )
                        throw error;
                      if (attempt === 14) {
                        fail(`BROWSER_DOM_UNAVAILABLE_${error.message.split('.')[1]}`);
                        return;
                      }
                    }
                    await new Promise((ready) => setTimeout(ready, 100));
                  }
                  fail('BROWSER_OBSERVATION_MISSING');
                } catch {
                  fail(`BROWSER_COMMAND_${phase}`);
                }
              })();
            });
            return live() ? ok(undefined) : denied();
          } catch {
            return denied();
          }
        };
        await callback(
          Object.freeze({
            navigate,
            async waitFor(id) {
              return live() && id === 'udm-ready' && observation ? ok(undefined) : denied();
            },
            async readObservation(id) {
              return live() && id === 'udm-ready' && observation ? ok(observation) : denied();
            },
          }),
        );
        return live() && observation ? ok(undefined) : denied();
      } catch {
        return denied();
      } finally {
        abort();
        signal.removeEventListener('abort', abort);
        if (directory)
          await rm(directory, {
            recursive: true,
            force: true,
            maxRetries: 3,
            retryDelay: 100,
          }).catch(() => {});
      }
    },
  });
}
