import { copyFile, mkdir } from 'node:fs/promises';

const target = process.argv[2];
if (!['desktop', 'mobile'].includes(target)) throw new Error('Unknown native target');
const directory = new URL(`../apps/${target}/runtime/generated/`, import.meta.url);
await mkdir(directory, { recursive: true });
await copyFile(
  new URL('../apps/preview/native-client/client.mjs', import.meta.url),
  new URL('client.mjs', directory),
);
