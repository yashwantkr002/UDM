import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.mts';

// Coverage observes TypeScript sources, while test:unit still exercises compiled exports.
export default mergeConfig(
  base,
  defineConfig({
    resolve: {
      alias: [
        {
          find: /^\.\.\/dist\/(dns-wire|dns-resolver|http-exchange|http-transport)\.js$/,
          replacement: fileURLToPath(
            new URL('./packages/network-engine/src/$1.ts', import.meta.url),
          ),
        },
        {
          find: /^\.\.\/dist\/attempt-authority\.js$/,
          replacement: fileURLToPath(
            new URL('./packages/network-engine/src/attempt-authority.ts', import.meta.url),
          ),
        },
        {
          find: /^\.\.\/dist\/operation-scope\.js$/,
          replacement: fileURLToPath(
            new URL('./packages/network-engine/src/operation-scope.ts', import.meta.url),
          ),
        },
        {
          find: /^@udm\/contracts$/,
          replacement: fileURLToPath(new URL('./packages/contracts/src/index.ts', import.meta.url)),
        },
        {
          find: /^@udm\/core$/,
          replacement: fileURLToPath(new URL('./packages/core/src/index.ts', import.meta.url)),
        },
        {
          find: /^@udm\/extractor-sdk$/,
          replacement: fileURLToPath(
            new URL('./packages/extractor-sdk/src/index.ts', import.meta.url),
          ),
        },
        {
          find: /^@udm\/extractors$/,
          replacement: fileURLToPath(
            new URL('./packages/extractors/src/index.ts', import.meta.url),
          ),
        },
        {
          find: /^@udm\/network-engine$/,
          replacement: fileURLToPath(
            new URL('./packages/network-engine/src/index.ts', import.meta.url),
          ),
        },
      ],
    },
    test: {
      coverage: {
        provider: 'v8',
        include: [
          'packages/contracts/src/**/*.ts',
          'packages/core/src/**/*.ts',
          'packages/extractor-sdk/src/**/*.ts',
          'packages/extractors/src/**/*.ts',
          'packages/network-engine/src/**/*.ts',
        ],
        exclude: ['**/*.d.ts'],
        reporter: ['text', 'json-summary', 'html'],
        reportsDirectory: './coverage/foundation',
        clean: true,
        reportOnFailure: true,
      },
    },
  }),
);
