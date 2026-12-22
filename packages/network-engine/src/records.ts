/** Read only own data fields; reject accessors, inherited and extra keys. */
export function exactRecord(
  input: unknown,
  keys: readonly string[],
): Record<string, unknown> | undefined {
  if (typeof input !== 'object' || input === null) return undefined;
  const prototype: unknown = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) return undefined;
  const actual = Reflect.ownKeys(input);
  if (actual.length !== keys.length || actual.some((key) => !keys.includes(String(key)))) {
    return undefined;
  }
  const record: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) return undefined;
    record[key] = descriptor.value;
  }
  return record;
}

/** An adapter must supply a dense bounded array of ordinary data values. */
export function denseArray(input: unknown, max: number): unknown[] | undefined {
  if (!Array.isArray(input) || Object.getPrototypeOf(input) !== Array.prototype) return undefined;
  const length: unknown = Object.getOwnPropertyDescriptor(input, 'length')?.value;
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0 || length > max) {
    return undefined;
  }
  const values: unknown[] = [];
  for (let index = 0; index < length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(input, String(index));
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) return undefined;
    values.push(descriptor.value);
  }
  return values;
}
