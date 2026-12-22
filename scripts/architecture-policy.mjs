import { isAbsolute, relative, resolve } from 'node:path';
import { existsSync, realpathSync } from 'node:fs';

export const workspaceNames = ['contracts', 'core'];
const sourceOwner = (path) => /^packages\/(contracts|core)\/src\//.exec(path)?.[1];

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
    for (const dependency of entry.dependencies) {
      const specifier = dependency.module;
      const target = resolvedPath(root, dependency.resolved);
      const relativeImport =
        typeof specifier === 'string' &&
        (specifier.startsWith('./') || specifier.startsWith('../'));
      const ownSource = relativeImport && sourceOwner(target) === owner;
      const publicContract =
        owner === 'core' &&
        specifier === '@udm/contracts' &&
        /^packages\/contracts\/dist\/index\.(?:js|d\.ts)$/.test(target);

      if (dependency.couldNotResolve || (!ownSource && !publicContract)) {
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
