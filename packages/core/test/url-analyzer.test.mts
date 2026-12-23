import { expect, test, vi } from 'vitest';
import {
  analyzeUrl,
  DEFAULT_URL_INPUT_POLICY,
  type UrlErrorCode,
  type UrlInputPolicy,
} from '@udm/core';

function success(input: string, policy?: UrlInputPolicy) {
  const result = analyzeUrl(input, policy);
  if (!result.ok) throw new Error('Expected fixture URL to pass syntax analysis');
  return result.value;
}

function rejected(input: unknown, code: UrlErrorCode, policy?: UrlInputPolicy) {
  const result = analyzeUrl(input, policy);
  if (result.ok) throw new Error('Expected fixture URL to fail syntax analysis');
  expect(result.error.code).toBe(code);
  expect(result.error.retryable).toBe(false);
  return result.error;
}

test('UDM-R1-F02-URL-001 analyzes absolute HTTP and HTTPS with default effective ports', () => {
  expect(success('http://media.example/video')).toStrictEqual({
    requestUrl: 'http://media.example/video',
    scheme: 'http',
    hostname: 'media.example',
    effectivePort: 80,
    origin: 'http://media.example',
    pathname: '/video',
    querySuffix: '',
  });
  expect(success('https://media.example')).toStrictEqual({
    requestUrl: 'https://media.example/',
    scheme: 'https',
    hostname: 'media.example',
    effectivePort: 443,
    origin: 'https://media.example',
    pathname: '/',
    querySuffix: '',
  });
});

test('UDM-R1-F02-URL-002 rejects wrong input types and blank input without coercion', () => {
  const coerce = vi.fn(() => 'https://media.example');
  for (const input of [undefined, null, 12, true, [], { toString: coerce }, '']) {
    rejected(input, 'INVALID_INPUT');
  }
  rejected(' ', 'INVALID_URL');
  expect(coerce).not.toHaveBeenCalled();
});

test('UDM-R1-F02-URL-003 enforces exact length and tighter configured limit', () => {
  const root = 'https://media.example/';
  const boundary = root + 'x'.repeat(8192 - root.length);
  expect(success(boundary).requestUrl).toBe(boundary);
  rejected(`${boundary}x`, 'INVALID_INPUT');
  const fragmentRoot = `${root}#`;
  const fragmentBoundary = fragmentRoot + '😀'.repeat((8192 - fragmentRoot.length) >> 1);
  const sized = fragmentBoundary.padEnd(8192, 'x');
  expect(sized.length).toBe(8192);
  expect(success(sized).requestUrl).toBe(root);
  rejected(`${sized}x`, 'INVALID_INPUT');
  expect(success(root, { maxInputLength: root.length }).requestUrl).toBe(root);
  rejected(root, 'INVALID_INPUT', { maxInputLength: root.length - 1 });
  expect(Object.isFrozen(DEFAULT_URL_INPUT_POLICY)).toBe(true);
  expect(DEFAULT_URL_INPUT_POLICY.maxInputLength).toBe(8192);
});

test('UDM-R1-F02-URL-004 rejects invalid policies and does not invoke accessors', () => {
  const get = vi.fn(() => 100);
  const throwing = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('fixture-secret');
      },
    },
  );
  const missingDescriptor = new Proxy(
    {},
    {
      ownKeys: () => ['maxInputLength'],
    },
  );
  const invalid: unknown[] = [
    null,
    0,
    [],
    {},
    { maxInputLength: '100' },
    { maxInputLength: 0 },
    { maxInputLength: -1 },
    { maxInputLength: 2.5 },
    { maxInputLength: Number.NaN },
    { maxInputLength: Infinity },
    { maxInputLength: 8193 },
    { maxInputLength: 100, extra: true },
    { maxInputLength: 100, [Symbol('extra')]: true },
    { wrongKey: 100 },
    Object.create({ maxInputLength: 100 }),
    Object.defineProperty({}, 'maxInputLength', { get }),
    throwing,
    missingDescriptor,
  ];
  for (const policy of invalid) {
    const error = rejected('https://media.example', 'INVALID_INPUT', policy as UrlInputPolicy);
    expect(JSON.stringify(error)).not.toContain('fixture-secret');
  }
  expect(get).not.toHaveBeenCalled();
  const nullPrototype = Object.assign(Object.create(null), { maxInputLength: 100 });
  expect(success('https://media.example', nullPrototype).hostname).toBe('media.example');
});

test('UDM-R1-F02-URL-005 rejects unsupported schemes and non-authority forms', () => {
  for (const input of ['ftp://media.example', 'file:///tmp/file', 'data:text/plain,hello']) {
    rejected(input, 'UNSUPPORTED_SCHEME');
  }
  for (const input of [
    '/video',
    '//media.example/video',
    'media.example',
    'https:media.example',
    'http:/media.example',
  ]) {
    rejected(input, 'INVALID_URL');
  }
});

test('UDM-R1-F02-URL-006 rejects embedded userinfo including empty credentials', () => {
  for (const input of [
    'https://user:secret@media.example/video?k=fixture-secret',
    'https://@media.example',
    'https://:@media.example',
    'https://user@media.example',
  ]) {
    const error = rejected(input, 'CREDENTIALS_FORBIDDEN');
    expect(JSON.stringify(error)).not.toContain(input);
    expect(JSON.stringify(error)).not.toContain('fixture-secret');
  }
});

test('UDM-R1-F02-URL-007 rejects literal control, whitespace, DEL and backslash', () => {
  for (const code of [...Array.from({ length: 33 }, (_, i) => i), 127, 92]) {
    const character = String.fromCharCode(code);
    rejected(`https://media.example/a${character}b`, 'INVALID_URL');
    rejected(`${character}https://media.example`, 'INVALID_URL');
    rejected(`https://media.example/#${character}`, 'INVALID_URL');
  }
});

test('UDM-R1-F02-URL-008 rejects malformed percent escapes and preserves valid bytes', () => {
  for (const input of [
    'https://media.example/%',
    'https://media.example/%0',
    'https://media.example/%G0',
    'https://media.example/?x=%zz',
    'https://media.example/#bad%',
  ]) {
    rejected(input, 'INVALID_URL');
  }
  const input = 'https://media.example/%2f%25?key=%00%5C%2B';
  expect(success(input).requestUrl).toBe(input);
});

test('UDM-R1-F02-URL-009 rejects malformed authority and encoded host', () => {
  rejected('https://media%2eexample/', 'HOST_FORBIDDEN');
  for (const input of [
    'https://',
    'https:///media.example',
    'https://?q=1',
    'https://media.example:',
    'https://[invalid]',
    'https://media<.example',
  ]) {
    rejected(input, 'INVALID_URL');
  }
});

test('UDM-R1-F02-URL-010 normalizes IDNA and scheme-default ports without alias rewriting', () => {
  expect(success('HTTPS://WWW.BÜCHER.EXAMPLE:443/Video').requestUrl).toBe(
    'https://www.xn--bcher-kva.example/Video',
  );
  expect(success('HTTP://Sub.MEDIA.EXAMPLE:080').requestUrl).toBe('http://sub.media.example/');
  expect(success('https://www.media.example/').hostname).toBe('www.media.example');
  expect(success('https://media.example/').hostname).toBe('media.example');
  expect(success('https://a.b.media.example/').hostname).toBe('a.b.media.example');
});

test('UDM-R1-F02-URL-011 preserves exact encoded resources and signed query order', () => {
  const pathname = '/V%2f%2F/%2B//part';
  const querySuffix = '?z=2&sig=a%2B+b%2f%2F&z=1&empty=&bare&next=%3F%23';
  const value = success(`HTTPS://MEDIA.EXAMPLE:443${pathname}${querySuffix}`);
  expect(value.pathname).toBe(pathname);
  expect(value.querySuffix).toBe(querySuffix);
  expect(value.requestUrl).toBe(`https://media.example${pathname}${querySuffix}`);
});

test('UDM-R1-F02-URL-012 retains empty query delimiters and inserts only absent path', () => {
  expect(success('https://media.example?').requestUrl).toBe('https://media.example/?');
  expect(success('https://media.example/path?').querySuffix).toBe('?');
  expect(success('https://media.example?x=1').requestUrl).toBe('https://media.example/?x=1');
  expect(success('https://media.example/').querySuffix).toBe('');
  expect(success('https://media.example/?#').requestUrl).toBe('https://media.example/?');
});

test('UDM-R1-F02-URL-013 rejects absolute dot segment and encoded dot rewriting', () => {
  for (const path of ['/a/../b', '/a/./b', '/a/%2e%2E/b', '/a/.%2e/b', '/a/%2E/b', '/a/..']) {
    rejected(`https://media.example${path}`, 'INVALID_URL');
  }
  expect(success('https://media.example/a%2Eb').pathname).toBe('/a%2Eb');
});

test('UDM-R1-F02-URL-014 rejects implicit path and query escaping', () => {
  for (const suffix of ['/café', '/a<b', '/a{b}', '/?x=café', "/?x='"]) {
    rejected(`https://media.example${suffix}`, 'INVALID_URL');
  }
  expect(success('https://media.example/caf%C3%A9?x=%27').querySuffix).toBe('?x=%27');
});

test('UDM-R1-F02-URL-015 freezes primitive analysis and separates raw fragment', () => {
  const value = success('https://media.example/a?q=1#nav%2f#section');
  expect(value.requestUrl).toBe('https://media.example/a?q=1');
  expect(value.fragment).toBe('#nav%2f#section');
  expect(Object.isFrozen(value)).toBe(true);
  expect(Reflect.set(value, 'hostname', 'other.example')).toBe(false);
  expect(
    Object.values(value).every((item) => typeof item === 'string' || typeof item === 'number'),
  ).toBe(true);
  expect(success('https://media.example/#').fragment).toBe('#');
  expect(success('https://media.example')).not.toHaveProperty('fragment');
});

test('UDM-R1-F02-URL-016 rejects non-default and malformed effective ports', () => {
  for (const input of [
    'http://media.example:443',
    'https://media.example:80',
    'https://media.example:8443',
    'https://media.example:0',
  ]) {
    rejected(input, 'PORT_FORBIDDEN');
  }
  for (const input of ['https://media.example:65536', 'http://media.example:abc']) {
    rejected(input, 'INVALID_URL');
  }
});

test('UDM-R1-F02-URL-017 rejects all raw IP forms including normalized alternatives', () => {
  for (const host of [
    '127.0.0.1',
    '127.1',
    '2130706433',
    '0x7f000001',
    '0177.0.0.1',
    '192.0.2.1',
    '[::1]',
    '[::ffff:127.0.0.1]',
    '[2001:db8::1]',
  ]) {
    rejected(`https://${host}/video`, 'HOST_FORBIDDEN');
  }
});

test('UDM-R1-F02-URL-018 rejects invalid DNS label and hostname forms', () => {
  for (const host of [
    'localhost',
    'media',
    'media.example.',
    'media..example',
    '-media.example',
    'media-.example',
    'media_name.example',
    `${'a'.repeat(64)}.example`,
    Array.from({ length: 4 }, () => 'a'.repeat(63)).join('.'),
  ]) {
    rejected(`https://${host}/video`, 'HOST_FORBIDDEN');
  }
  expect(success(`https://${'a'.repeat(63)}.example`).hostname.length).toBe(71);
});

test('UDM-R1-F02-URL-019 returns fixed immutable sanitized nonretryable failures', () => {
  const examples: [unknown, UrlErrorCode, string][] = [
    [null, 'INVALID_INPUT', 'Invalid URL input or input policy.'],
    ['https://[fixture-secret]', 'INVALID_URL', 'Invalid or ambiguous URL.'],
    [
      'ftp://fixture-secret.example',
      'UNSUPPORTED_SCHEME',
      'Only HTTP and HTTPS URLs are supported.',
    ],
    [
      'https://fixture-secret@media.example',
      'CREDENTIALS_FORBIDDEN',
      'Embedded URL credentials are prohibited.',
    ],
    ['https://fixture-secret/', 'HOST_FORBIDDEN', 'The URL hostname is not supported.'],
    [
      'https://fixture-secret.example:1234',
      'PORT_FORBIDDEN',
      'Only scheme-default ports are supported.',
    ],
  ];
  for (const [input, code, message] of examples) {
    const error = rejected(input, code);
    expect(error).toStrictEqual({ code, message, retryable: false });
    expect(Object.isFrozen(error)).toBe(true);
    expect(JSON.stringify(error)).not.toContain('fixture-secret');
  }
});
