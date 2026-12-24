// The preview adapter is intentionally restricted to a single loopback endpoint.
// All tokens are closure-local; neither a UI nor a file path can authorize a request.
const id = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const sha = /^[0-9a-f]{64}$/;
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const jobId = (value) => {
  assert(typeof value === 'string' && id.test(value), 'INVALID_JOB');
  return value;
};

export function createNativeClient({ fetchImpl, uuid, port = 4173 }) {
  assert(Number.isInteger(port) && port >= 1024 && port <= 65535, 'INVALID_PORT');
  const origin = `http://127.0.0.1:${port}/native-preview/v1`;
  let token;
  let expiry = 0;
  async function request(path, method = 'GET', body, signal, key) {
    const pairing = path === '/pair';
    assert(pairing || (token && Date.now() < expiry), 'PAIR_REQUIRED');
    const response = await fetchImpl(origin + path, {
      method,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal,
      headers: {
        ...(pairing ? {} : { Authorization: `Bearer ${token}` }),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (response.redirected || (response.url && response.url !== origin + path)) {
      await response.body?.cancel().catch(() => {});
      throw new Error('REDIRECT_DENIED');
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if (response.status === 401 && !pairing) {
        token = undefined;
        expiry = 0;
      }
      throw new Error(`REQUEST_${response.status}`);
    }
    return response;
  }
  async function json(path, method, body, key) {
    const response = await request(path, method, body, undefined, key);
    assert(
      response.headers.get('Content-Type')?.startsWith('application/json'),
      'INVALID_RESPONSE',
    );
    const reader = response.body?.getReader();
    assert(reader, 'STREAM_REQUIRED');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let data = '',
      bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        assert(bytes <= 1048576, 'RESPONSE_LIMIT');
        data += decoder.decode(value, { stream: true });
      }
      return JSON.parse(data + decoder.decode());
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
  async function list() {
    const result = await json('/jobs');
    assert(Array.isArray(result.jobs) && result.jobs.length <= 1000, 'INVALID_JOBS');
    return result.jobs;
  }
  return Object.freeze({
    async pair(code) {
      assert(typeof code === 'string' && /^[A-Za-z0-9_-]{24}$/.test(code), 'INVALID_CODE');
      const result = await json('/pair', 'POST', { code });
      assert(
        /^[A-Za-z0-9_-]{43}$/.test(result.sessionToken) &&
          Number.isSafeInteger(result.expiresAt) &&
          result.expiresAt > Date.now(),
        'INVALID_SESSION',
      );
      token = result.sessionToken;
      expiry = result.expiresAt;
      return { storageMode: result.storageMode, expiresAt: expiry };
    },
    async logout() {
      try {
        await json('/logout', 'POST', {});
      } finally {
        token = undefined;
        expiry = 0;
      }
    },
    list,
    inspect(url) {
      assert(
        typeof url === 'string' && url.length <= 4096 && url.startsWith('https://'),
        'INVALID_URL',
      );
      return json('/inspections', 'POST', { url }, uuid());
    },
    download(inspectionId, optionId) {
      assert(
        typeof optionId === 'string' && optionId.length > 0 && optionId.length <= 256,
        'INVALID_OPTION',
      );
      return json('/downloads', 'POST', { inspectionId: jobId(inspectionId), optionId }, uuid());
    },
    control(job, action, version) {
      assert(['cancel', 'pause', 'resume'].includes(action), 'INVALID_ACTION');
      assert(
        action === 'cancel' || (typeof version === 'string' && /^[0-9]{1,20}$/.test(version)),
        'INVALID_VERSION',
      );
      return json(`/jobs/${jobId(job)}/${action}`, 'POST', action === 'cancel' ? {} : { version });
    },
    async deliver(job, { openSink, hash, maxBytes = 2147483648, signal, onProgress = () => {} }) {
      jobId(job);
      const jobs = await list();
      const asset = jobs.find((row) => row.id === job && row.status === 'completed')?.asset;
      assert(
        asset &&
          Number.isSafeInteger(asset.bytes) &&
          asset.bytes > 0 &&
          asset.bytes <= maxBytes &&
          sha.test(asset.sha256),
        'ASSET_UNAVAILABLE',
      );
      const response = await request(`/assets/${job}`, 'GET', undefined, signal);
      let reader,
        sink,
        committed = false;
      try {
        assert(
          response.status === 200 &&
            response.headers.get('Content-Type') === 'application/octet-stream' &&
            response.headers.get('Content-Length') === String(asset.bytes) &&
            response.headers.get('ETag') === `"sha256-${asset.sha256}"` &&
            response.headers.get('X-UDM-SHA256') === asset.sha256,
          'ASSET_HEADERS',
        );
        reader = response.body?.getReader();
        assert(reader, 'STREAM_REQUIRED');
        sink = await openSink(job);
        let bytes = 0;
        for (;;) {
          assert(!signal?.aborted, 'CANCELLED');
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          assert(bytes <= asset.bytes, 'ASSET_LIMIT');
          hash.update(value);
          await sink.write(value);
          onProgress(bytes, asset.bytes);
        }
        assert(
          !signal?.aborted && bytes === asset.bytes && hash.hex() === asset.sha256,
          'ASSET_INTEGRITY',
        );
        await sink.commit();
        committed = true;
        return { bytes, sha256: asset.sha256 };
      } finally {
        if (reader) {
          await reader.cancel().catch(() => {});
          reader.releaseLock();
        } else await response.body?.cancel().catch(() => {});
        if (sink && !committed) await sink.abort();
      }
    },
  });
}
