import { createBrowserSaveAdapter } from './platform.js';

const saveAdapter = createBrowserSaveAdapter(document);
const $ = (id) => document.getElementById(id);
const make = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
};
const size = (bytes) =>
  bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KiB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
const messages = {
  PAIR_REQUIRED: 'Connect using the terminal pairing code.',
  INVALID_PAIRING_CODE: 'Incorrect pairing code.',
  PAIRING_UNAVAILABLE: 'Restart the local preview to obtain a new pairing code.',
  UNSUPPORTED_SOURCE: 'This URL is not a registered or explicitly approved source.',
  INVALID_URL: 'Enter a valid HTTP(S) URL.',
  SOURCE_CHANGED: 'The media changed since inspection. Inspect it again.',
  SELECTION_EXPIRED: 'Selection expired. Inspect the source again.',
  STORAGE_LIMIT: 'Remove an existing server file and try again.',
  RESPONSE_LIMIT: 'The media exceeds the selected transfer or processing limit.',
  DNS_FAILED: 'The approved DNS resolver could not resolve the source.',
  DEADLINE_EXCEEDED: 'The operation timed out.',
  CHECKPOINT_REQUIRED: 'Pause requires a committed range. Recheck the current job.',
  STALE_VERSION: 'Job changed. Refresh and try again.',
  DURABLE_REQUIRED: 'Pause and resume require native durable mode.',
  POLICY_DENIED: 'The source was denied by destination policy.',
};
let selectedId = null;
let saveLimit = 33554432;
let demoUrl = '';
let timer;
let polling = false;
let jobs = [];
const progressSamples = new Map();
const message = (code) => messages[code] ?? `Operation failed (${code}).`;

async function request(path, method = 'GET', body) {
  const headers =
    method === 'GET'
      ? {}
      : { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() };
  const response = await fetch(`/preview-api${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'REQUEST_FAILED');
  return data;
}

function notice(text = '') {
  $('notice').textContent = text;
}
function action(text, handler, secondary = false) {
  const button = make('button', text, secondary ? 'secondary' : '');
  button.type = 'button';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await handler();
    } catch (error) {
      notice(message(error.message));
    } finally {
      button.disabled = false;
    }
  });
  return button;
}

function render() {
  const list = $('job-list');
  list.replaceChildren();
  $('job-count').textContent = jobs.length ? `${jobs.length} jobs` : '';
  const selected = jobs.find((j) => j.id === selectedId);
  const section = $('selection');
  section.hidden = !selected?.inspection;
  if (selected?.error) notice(message(selected.error));
  if (selected?.inspection) {
    const inspection = selected.inspection;
    $('media-title').textContent = inspection.title;
    $('media-detail').textContent =
      inspection.route === 'demo'
        ? 'Included original video · choose a resolution'
        : 'Verified MP4 · available source formats';
    $('formats').replaceChildren();
    for (const format of [...inspection.options].sort(
      (a, b) => (b.height ?? 0) - (a.height ?? 0),
    )) {
      const card = make('div', '', 'format');
      card.append(
        make('strong', format.label),
        make('span', `MP4 · ${size(format.bytes)}`, 'meta'),
      );
      if (format.width && format.height)
        card.append(make('span', `${format.width} × ${format.height}`, 'meta'));
      if (format.bytes > saveLimit) {
        card.append(make('span', 'Requires durable mode', 'meta'));
      } else
        card.append(
          action('Create download', async () => {
            await request('/downloads', 'POST', { inspectionId: selected.id, optionId: format.id });
            notice('Download job accepted.');
            await poll();
          }),
        );
      $('formats').append(card);
    }
  }

  if (!jobs.length) list.append(make('div', 'No jobs yet. Paste a URL to get started.', 'empty'));
  for (const job of jobs) {
    const row = make('article', '', 'job');
    const info = make('div');
    info.append(make('strong', job.label));
    const meta = make('div', '', 'job-meta');
    meta.append(make('span', job.status.replaceAll('_', ' '), `status ${job.status}`));
    if (!['completed', 'failed', 'cancelled', 'expired'].includes(job.status))
      meta.append(make('span', job.stage.replaceAll('_', ' '), 'meta'));
    if (job.error && job.status === 'failed') meta.append(make('span', message(job.error), 'meta'));
    if (job.transfer) {
      const { bytes, total } = job.transfer;
      const last = progressSamples.get(job.id);
      const percent = total > 0 ? Math.min(100, Math.floor((bytes * 100) / total)) : 0;
      const detail = make(
        'span',
        `${size(bytes)} / ${size(total)} · ${percent}% committed`,
        'meta',
      );
      meta.append(detail);
      if (job.status === 'running' && last?.rate > 0)
        meta.append(make('span', `${size(last.rate)}/s observed`, 'meta'));
      const progress = make('progress', '', 'transfer-progress');
      progress.max = total;
      progress.value = bytes;
      progress.setAttribute('aria-label', 'Committed download bytes');
      info.append(progress);
    }
    if (job.asset) meta.append(make('span', size(job.asset.bytes), 'meta'));
    info.append(meta);
    const actions = make('div', '', 'actions');
    if (job.inspection)
      actions.append(
        action(
          'Formats',
          async () => {
            selectedId = job.id;
            notice();
            render();
          },
          true,
        ),
      );
    if (job.transfer?.canPause || job.status === 'paused') {
      const command = job.status === 'paused' ? 'resume' : 'pause';
      actions.append(
        action(
          command === 'pause' ? 'Pause' : 'Resume',
          async () => {
            await request(`/jobs/${job.id}/${command}`, 'POST', { version: job.version });
            await poll();
          },
          true,
        ),
      );
    }
    if (['queued', 'running', 'retry_wait', 'pause_requested', 'paused'].includes(job.status))
      actions.append(
        action(
          'Cancel',
          async () => {
            await request(`/jobs/${job.id}/cancel`, 'POST', {});
            await poll();
          },
          true,
        ),
      );
    if (job.asset) {
      const save = make('a', 'Save file ↓', 'action');
      saveAdapter.configureLink(save, job.id);
      actions.append(
        save,
        action(
          'Remove',
          async () => {
            await request(`/assets/${job.id}`, 'DELETE', {});
            await poll();
          },
          true,
        ),
      );
    }
    row.append(info, actions);
    list.append(row);
  }
}

async function poll() {
  if (polling) return;
  polling = true;
  try {
    const { jobs: current } = await request('/jobs');
    const now = performance.now();
    const retained = new Set();
    for (const job of current) {
      if (!job.transfer) continue;
      retained.add(job.id);
      const last = progressSamples.get(job.id);
      const bytes = job.transfer.bytes;
      const rate =
        last &&
        last.status === 'running' &&
        job.status === 'running' &&
        bytes > last.bytes &&
        now > last.now
          ? ((bytes - last.bytes) * 1000) / (now - last.now)
          : 0;
      progressSamples.set(job.id, { bytes, now, rate, status: job.status });
    }
    for (const key of progressSamples.keys()) if (!retained.has(key)) progressSamples.delete(key);
    jobs = current;
    render();
  } catch (error) {
    if (error.message === 'PAIR_REQUIRED') {
      clearInterval(timer);
      $('workspace').hidden = true;
      $('pair').hidden = false;
    } else notice(message(error.message));
  } finally {
    polling = false;
  }
}
function enter(data) {
  demoUrl = data.demoUrl;
  saveLimit = data.storageMode === 'durable' ? 2147483648 : 33554432;
  $('media-limit').textContent =
    data.storageMode === 'durable' ? 'Direct MP4 · up to 2 GiB' : 'MP4 · up to 32 MiB';
  $('storage-note').textContent =
    data.storageMode === 'durable'
      ? 'Local jobs and verified files persist across restarts.'
      : 'Jobs and files in this preview are temporary. Restarting clears them.';
  $('pair').hidden = true;
  $('workspace').hidden = false;
  void poll();
  clearInterval(timer);
  timer = setInterval(() => {
    void poll();
  }, 1500);
}

$('pair-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    enter(await request('/pair', 'POST', { code: $('pair-code').value }));
    $('pair-code').value = '';
  } catch (error) {
    $('pair-status').textContent = message(error.message);
  }
});
$('inspect-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('inspect-button').disabled = true;
  notice();
  try {
    const job = await request('/inspections', 'POST', { url: $('url').value.trim() });
    selectedId = job.id;
    $('url').value = '';
    notice('Inspection accepted.');
    await poll();
  } catch (error) {
    notice(message(error.message));
  } finally {
    $('inspect-button').disabled = false;
  }
});
$('demo-button').addEventListener('click', () => {
  $('url').value = demoUrl;
  $('inspect-form').requestSubmit();
});
request('/session')
  .then(enter)
  .catch(() => {});
