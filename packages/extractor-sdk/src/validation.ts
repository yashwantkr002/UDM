import { analyzeUrl } from '@udm/core';

export function requireValue(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid extractor data.');
}

// Read a closed data shape once. Never invoke an accessor or copy unknown keys.
export function record(input: unknown, keys: string): Record<string, unknown> {
  requireValue(input !== null && typeof input === 'object');
  const proto = Object.getPrototypeOf(input);
  requireValue(proto === Object.prototype || proto === null);
  const allowed = keys.split(' ');
  const result: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(input)) {
    requireValue(typeof key === 'string' && allowed.includes(key));
    const field = Object.getOwnPropertyDescriptor(input, key);
    requireValue(field && Object.hasOwn(field, 'value'));
    result[key] = field.value;
  }
  return result;
}

export function list<T>(input: unknown, max: number, parse: (item: unknown) => T): readonly T[] {
  requireValue(Array.isArray(input));
  const length: unknown = Object.getOwnPropertyDescriptor(input, 'length')?.value;
  requireValue(
    typeof length === 'number' && Number.isInteger(length) && length > 0 && length <= max,
  );
  requireValue(Reflect.ownKeys(input).length === length + 1);
  const output: T[] = [];
  for (let index = 0; index < length; index++) {
    const data = Object.getOwnPropertyDescriptor(input, String(index));
    requireValue(data && Object.hasOwn(data, 'value'));
    output.push(parse(data.value));
  }
  return Object.freeze(output);
}

export function text(value: unknown, limit: number): string {
  requireValue(typeof value === 'string' && value.length <= limit && value.trim().length);
  return value;
}

export function identifier(value: unknown): string {
  const id = text(value, 128);
  requireValue(/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id));
  return id;
}

export function candidate(value: unknown): string {
  const result = analyzeUrl(value);
  requireValue(result.ok && result.value.fragment === undefined);
  return result.value.requestUrl;
}

export function stableVersion(input: unknown): string {
  const version = text(input, 20);
  requireValue(/^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/.test(version));
  return version;
}

export function compare(a: string, b: string): number {
  const right = b.split('.');
  for (const [index, part] of a.split('.').entries()) {
    const delta = Number(part) - Number(right[index]);
    if (delta) return delta;
  }
  return 0;
}
