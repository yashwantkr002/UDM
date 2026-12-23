import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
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
export function createOwnedBrowser({ executable, operation, signal, guard, diagnostic }) {
  let closed = false;
  let child;
  let used = false;
  // Trusted qualification hook: fixed classifications only, never raw browser logs.
  const report = (code) => {
    try {
      diagnostic?.(code);
    } catch {}
  };
  const abort = () => {
    closed = true;
    child?.kill();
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
        const filename = join(directory, 'owned.html');
        await writeFile(filename, html, { mode: 0o600, flag: 'wx' });
        if (!live()) return denied();
        const navigate = async (url) => {
          if (navigated || !live() || url !== DYNAMIC_DEMO_URL) return denied();
          navigated = true;
          const ms = Math.min(12000, Date.parse(operation.deadlineAt) - Date.now());
          if (ms <= 0) return denied();
          try {
            observation = await new Promise((resolve, reject) => {
              let output = '';
              let stderr = '';
              let settled = false;
              let exited = false;
              let exitCode;
              const complete = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                const payload = /<pre id="udm-ready">([A-Za-z0-9+/=]{1,8192})<\/pre>/.exec(
                  output,
                )?.[1];
                if (exitCode === 0 && live() && payload) {
                  resolve(Buffer.from(payload, 'base64').toString('utf8'));
                } else {
                  report(
                    /No usable sandbox|Failed to move to new namespace|SUID sandbox/i.test(stderr)
                      ? 'SANDBOX_UNAVAILABLE'
                      : exitCode === 0
                        ? 'OBSERVATION_MISSING'
                        : 'BROWSER_EXIT_FAILED',
                  );
                  reject(new Error('No verified observation'));
                }
              };
              const timer = setTimeout(() => {
                if (exited) {
                  // Some Chromium helper processes inherit pipes after the main
                  // browser exits. Do not wait beyond the bounded operation.
                  complete();
                } else {
                  settled = true;
                  report(
                    /No usable sandbox|Failed to move to new namespace|SUID sandbox/i.test(stderr)
                      ? 'SANDBOX_UNAVAILABLE'
                      : output
                        ? 'BROWSER_TIMEOUT_WITH_OUTPUT'
                        : 'BROWSER_TIMEOUT',
                  );
                  child?.kill();
                  reject(new Error('Browser timeout'));
                }
                child?.stdout.destroy();
                child?.stderr.destroy();
              }, ms);
              child = spawn(
                executable,
                [
                  '--headless',
                  '--disable-gpu',
                  '--disable-dev-shm-usage',
                  '--disable-default-apps',
                  '--timeout=5000',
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
                  '--dump-dom',
                  pathToFileURL(filename).href,
                ],
                {
                  stdio: ['ignore', 'pipe', 'pipe'],
                  windowsHide: true,
                  shell: false,
                  env: browserEnv(),
                },
              );
              signal.addEventListener('abort', abort, { once: true });
              child.stdout.on('data', (chunk) => {
                if (output.length + chunk.length > 65536) {
                  child?.kill();
                  reject(new Error('Browser output limit'));
                } else output += chunk.toString('utf8');
              });
              child.stderr.on('data', (chunk) => {
                if (stderr.length < 8192)
                  stderr += chunk.toString('utf8').slice(0, 8192 - stderr.length);
              });
              child.once('error', (error) => {
                settled = true;
                report('BROWSER_SPAWN_FAILED');
                clearTimeout(timer);
                reject(error);
              });
              child.once('exit', (code) => {
                exited = true;
                exitCode = code;
              });
              child.once('close', (code) => {
                exitCode = code;
                complete();
              });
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
