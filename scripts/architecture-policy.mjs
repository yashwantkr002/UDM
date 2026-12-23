import { isAbsolute, relative, resolve } from 'node:path';
import { existsSync, realpathSync } from 'node:fs';

export const workspaceNames = [
  'browser-engine',
  'media-engine',
  'media-processor',
  'download-engine',
  'database',
  'queue',
  'contracts',
  'core',
  'extractor-sdk',
  'extractors',
  'network-engine',
];
const sourceOwner = (path) =>
  /^packages\/(contracts|core|extractor-sdk|extractors|network-engine|database|queue|browser-engine|media-engine|media-processor|download-engine)\/src\//.exec(
    path,
  )?.[1] ?? (/^apps\/preview\/src\//.test(path) ? 'preview' : undefined);

export function graphPath(root, path) {
  if (typeof path !== 'string') return '';
  const normalized = path.replaceAll('\\', '/');
  if (!isAbsolute(path)) return normalized;
  return relative(root, path).replaceAll('\\', '/');
}

// Resolve workspace junctions/symlinks reported by the dependency resolver.
// Non-file specifiers (e.g. node:fs) remain unchanged.
export function resolvedPath(root, path) {
  const normalized = graphPath(root, path);
  const absolute = resolve(root, normalized);
  if (!existsSync(absolute)) return normalized;
  return graphPath(root, realpathSync(absolute));
}

export function checkSourceImports(root, modules) {
  const violations = [];
  for (const entry of modules) {
    const from = graphPath(root, entry.source);
    const owner = sourceOwner(from);
    if (!owner) continue;
    const site = /^(packages\/extractors\/src\/sites\/[^/]+\/)/.exec(from)?.[1];
    for (const dependency of entry.dependencies) {
      const specifier = dependency.module;
      const target = resolvedPath(root, dependency.resolved);
      const relativeImport =
        typeof specifier === 'string' &&
        (specifier.startsWith('./') || specifier.startsWith('../'));
      const ownSource =
        relativeImport && sourceOwner(target) === owner && (!site || target.startsWith(site));
      const publicContract =
        !['contracts', 'database', 'queue'].includes(owner) &&
        specifier === '@udm/contracts' &&
        /^packages\/contracts\/dist\/index\.(?:js|d\.ts)$/.test(target);

      const publicCore =
        !site &&
        (owner === 'network-engine' ||
          owner === 'extractor-sdk' ||
          owner === 'extractors' ||
          owner === 'preview' ||
          owner === 'database' ||
          owner === 'browser-engine' ||
          owner === 'download-engine' ||
          owner === 'media-processor') &&
        specifier === '@udm/core' &&
        /^packages\/core\/dist\/index\.(?:js|d\.ts)$/.test(target);
      const publicSdk =
        owner === 'extractors' &&
        specifier === '@udm/extractor-sdk' &&
        /^packages\/extractor-sdk\/dist\/index\.(?:js|d\.ts)$/.test(target);
      const adapterImport =
        from === 'packages/network-engine/src/dns-resolver.ts' ||
        from === 'packages/network-engine/src/http-exchange.ts';
      const builtin = specifier.replace(/^node:/, '');
      const adapterAllowed =
        adapterImport &&
        dependency.dependencyTypes?.includes('core') &&
        target.replace(/^node:/, '') === builtin &&
        (builtin === 'net' ||
          (from.endsWith('/http-exchange.ts') && ['http', 'tls'].includes(builtin)));
      const addressSyntax =
        from === 'packages/network-engine/src/ip-address.ts' &&
        (specifier === 'node:net' || specifier === 'net') &&
        (target === 'net' || target === 'node:net') &&
        dependency.dependencyTypes?.includes('core');

      const previewPublic =
        owner === 'preview' &&
        (([
          '@udm/browser-engine',
          '@udm/media-engine',
          '@udm/media-processor',
          '@udm/download-engine',
        ].includes(specifier) &&
          target === `packages/${specifier.slice(5)}/src/index.mjs`) ||
          (specifier === '@udm/database' && target === 'packages/database/src/index.mjs') ||
          (specifier === '@udm/queue' && target === 'packages/queue/src/index.mjs') ||
          (specifier === '@udm/extractors' &&
            /^packages\/extractors\/dist\/index\.(?:js|d\.ts)$/.test(target)) ||
          (specifier === '@udm/network-engine' &&
            /^packages\/network-engine\/dist\/index\.(?:js|d\.ts)$/.test(target)));
      const previewBuiltin =
        owner === 'preview' &&
        dependency.dependencyTypes?.includes('core') &&
        target.replace(/^node:/, '') === builtin &&
        (builtin === 'crypto' ||
          (builtin === 'fs' && /\/(media|server|spool)\.mjs$/.test(from)) ||
          (['fs/promises', 'path', 'os'].includes(builtin) &&
            from === 'apps/preview/src/spool.mjs') ||
          (['http', 'stream/promises'].includes(builtin) &&
            from === 'apps/preview/src/server.mjs'));

      const databaseAllowed =
        owner === 'database' &&
        ((dependency.dependencyTypes?.includes('core') &&
          builtin === 'crypto' &&
          target.replace(/^node:/, '') === builtin) ||
          (from === 'packages/database/src/index.mjs' &&
            ((specifier === '../dist/generated/client.ts' &&
              target === 'packages/database/dist/generated/client.ts') ||
              (specifier === '@prisma/adapter-pg' &&
                /^node_modules\/@prisma\/adapter-pg\//.test(target)))));
      const queueAllowed =
        from === 'packages/queue/src/index.mjs' &&
        ['bullmq', 'ioredis'].includes(specifier) &&
        target.startsWith(`node_modules/${specifier}/`);

      const browserAdapter =
        from === 'packages/browser-engine/src/index.mjs' &&
        dependency.dependencyTypes?.includes('core') &&
        target.replace(/^node:/, '') === builtin &&
        ['child_process', 'fs/promises', 'os', 'path', 'url'].includes(builtin);
      const downloadAdapter =
        from === 'packages/download-engine/src/index.mjs' &&
        ((dependency.dependencyTypes?.includes('core') &&
          target.replace(/^node:/, '') === 'crypto' &&
          builtin === 'crypto') ||
          (specifier === '@udm/media-engine' && target === 'packages/media-engine/src/index.mjs'));
      const processorAdapter =
        from === 'packages/media-processor/src/index.mjs' &&
        ((dependency.dependencyTypes?.includes('core') &&
          target.replace(/^node:/, '') === builtin &&
          ['child_process', 'path'].includes(builtin)) ||
          (specifier === '@udm/media-engine' && target === 'packages/media-engine/src/index.mjs'));
      if (
        dependency.couldNotResolve ||
        (!ownSource &&
          !publicContract &&
          !publicCore &&
          !publicSdk &&
          !addressSyntax &&
          !adapterAllowed &&
          !previewPublic &&
          !previewBuiltin &&
          !databaseAllowed &&
          !queueAllowed &&
          !browserAdapter &&
          !downloadAdapter &&
          !processorAdapter)
      ) {
        violations.push({
          rule: 'public-entrypoint-only',
          from,
          to: target,
          specifier,
        });
      }
    }
  }
  return violations;
}
