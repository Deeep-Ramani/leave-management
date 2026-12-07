#!/usr/bin/env node
/**
 * verify_swagger.js — static check that every Express route is registered in
 * the OpenAPI registry, and that no registration describes a route that
 * doesn't exist.
 *
 * Docs in this repo are contract-first (@asteasolutions/zod-to-openapi): each
 * src/modules/**\/*.routes[.vN].ts file calls `registry.registerPath({ method, path })`
 * right above its `router.<verb>('<path>', ...)` line. This script pairs the
 * two up per file without booting the app (no DB/Redis/env needed).
 *
 * How the full path is derived (the "prefix"): the script follows the real
 * mounts, starting at src/app.ts — `app.use('/api', apiRoutes)` →
 * src/routes/index.ts `router.use('/v1', ...)` → src/routes/v1/index.ts (each mounts src/modules/<name>/<name>.routes.ts)
 * `router.use('/departments', departmentRoutes)` — by resolving each
 * `import X from './x.js'` used in a `.use('<prefix>', X)` call. A route file
 * mounted more than once (v2 re-mounts the v1 routers) passes if its
 * registration matches ANY of its mount prefixes. Full path =
 * prefix + router path (with `/` → '' and `:param` → `{param}`).
 *
 * Usage (from the repo root):
 *   node .claude/skills/swagger-sync/scripts/verify_swagger.js
 *   node .claude/skills/swagger-sync/scripts/verify_swagger.js --path "/api/v1/orders/{id}" --method patch
 *
 * Exits 1 with a list of mismatches; exits 0 when every route file is in sync.
 * The runtime counterpart is tests/integration/openapi.test.ts (needs `pnpm test`).
 *
 * ESM on purpose: package.json has "type": "module", so .js files are ES modules.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ENTRY = path.join(ROOT, 'src', 'app.ts');
const ROUTES_DIR = path.join(ROOT, 'src', 'modules');
const VERBS = ['get', 'post', 'put', 'patch', 'delete'];

const rel = file => path.relative(ROOT, file);
const lineOf = (source, index) => source.slice(0, index).split('\n').length;

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      flags[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return flags;
}

/**
 * `import fooRoutes from './foo.routes.js'` and the conditional form
 * `const { default: fooRoutes } = await import('./foo.routes.js')` (used for
 * feature-flagged routers) → { fooRoutes: '/abs/src/.../foo.routes.ts' }
 */
function relativeImports(file, source) {
  const imports = {};
  const patterns = [
    /import\s+(\w+)\s+from\s+['"](\.{1,2}\/[^'"]+)\.js['"]/g,
    /\{\s*default:\s*(\w+)\s*\}\s*=\s*await\s+import\(\s*['"](\.{1,2}\/[^'"]+)\.js['"]\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of source.matchAll(re)) {
      const target = path.resolve(path.dirname(file), `${m[2]}.ts`);
      if (fs.existsSync(target)) imports[m[1]] = target;
    }
  }
  return imports;
}

/** Walks `.use('<prefix>', ..., importedRouter)` from src/app.ts → { file: Set<prefix> }. */
function collectMounts(file, prefix, mounts, seen = new Set()) {
  const key = `${file}|${prefix}`;
  if (seen.has(key)) return;
  seen.add(key);

  const source = fs.readFileSync(file, 'utf8');
  const imports = relativeImports(file, source);
  const re = /\.use\(\s*['"]([^'"]*)['"]\s*,([^)]*)\)/g;
  for (const m of source.matchAll(re)) {
    const args = m[2].split(',').map(arg => arg.trim());
    for (const arg of args) {
      const target = imports[arg];
      if (!target) continue;
      const childPrefix = prefix + m[1];
      if (!mounts.has(target)) mounts.set(target, new Set());
      mounts.get(target).add(childPrefix);
      collectMounts(target, childPrefix, mounts, seen);
    }
  }
}

function listRouteFiles(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap(entry => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return listRouteFiles(full);
      return /\.routes(\.v\d+)?\.ts$/.test(entry.name) ? [full] : [];
    })
    .sort();
}

/** `router.get('/:id', ...)` → [{ method: 'get', path: '/:id', line }] (multi-line calls OK). */
function routerLines(source) {
  const re = new RegExp(`\\brouter\\.(${VERBS.join('|')})\\(\\s*(['"\`])([^'"\`]*)\\2`, 'g');
  return [...source.matchAll(re)].map(m => ({
    method: m[1],
    path: m[3],
    line: lineOf(source, m.index),
  }));
}

/** `registry.registerPath({ method: 'get', path: '/api/v1/x', ... })` → [{ method, path, line }]. */
function registrations(source) {
  const marker = 'registry.registerPath(';
  const found = [];
  let index = source.indexOf(marker);
  while (index !== -1) {
    const next = source.indexOf(marker, index + marker.length);
    const chunk = source.slice(index, next === -1 ? undefined : next);
    const method = /\bmethod:\s*['"](\w+)['"]/.exec(chunk);
    const routePath = /\bpath:\s*['"]([^'"]+)['"]/.exec(chunk);
    found.push({
      method: method ? method[1].toLowerCase() : null,
      path: routePath ? routePath[1] : null,
      line: lineOf(source, index),
    });
    index = next;
  }
  return found;
}

const fullPath = (prefix, routerPath) => {
  const joined = prefix + (routerPath === '/' ? '' : routerPath);
  return (joined || '/').replace(/[:*](\w+)/g, '{$1}');
};

function main() {
  const flags = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(ENTRY) || !fs.existsSync(ROUTES_DIR)) {
    console.error(`Run this from the repo root (expected ${rel(ENTRY)} and ${rel(ROUTES_DIR)}/).`);
    process.exit(1);
  }

  const mounts = new Map();
  collectMounts(ENTRY, '', mounts);

  const problems = [];
  const documented = [];

  for (const file of listRouteFiles(ROUTES_DIR)) {
    const source = fs.readFileSync(file, 'utf8');
    const routes = routerLines(source);
    const regs = registrations(source);
    const prefixes = [...(mounts.get(file) ?? [])];

    if (prefixes.length === 0) {
      if (routes.length > 0 || regs.length > 0) {
        problems.push(
          `${rel(file)}: not mounted from src/app.ts (add it to a routes index.ts .use(...))`,
        );
      }
      continue;
    }

    const seen = new Set();
    for (const reg of regs) {
      if (!reg.method || !reg.path) {
        problems.push(`${rel(file)}:${reg.line}: registerPath without a literal method/path`);
        continue;
      }
      const key = `${reg.method} ${reg.path}`;
      if (seen.has(key)) {
        problems.push(
          `${rel(file)}:${reg.line}: duplicate registerPath ${reg.method.toUpperCase()} ${reg.path}`,
        );
      }
      seen.add(key);
    }

    const matchedRegs = new Set();
    for (const route of routes) {
      const candidates = prefixes.map(prefix => fullPath(prefix, route.path));
      const reg = regs.find(r => r.method === route.method && candidates.includes(r.path));
      if (reg) {
        matchedRegs.add(reg);
        documented.push(`${route.method.toUpperCase().padEnd(6)} ${reg.path}`);
      } else {
        problems.push(
          `${rel(file)}:${route.line}: router.${route.method}('${route.path}') has no registerPath ` +
            `({ method: '${route.method}', path: '${candidates[0]}' })`,
        );
      }
    }

    for (const reg of regs) {
      if (reg.method && reg.path && !matchedRegs.has(reg)) {
        problems.push(
          `${rel(file)}:${reg.line}: registerPath ${reg.method.toUpperCase()} ${reg.path} has no ` +
            `matching router line (mounted at: ${prefixes.join(', ')})`,
        );
      }
    }
  }

  console.log(`Documented routes (${documented.length}):\n`);
  for (const entry of documented.sort((a, b) => a.slice(7).localeCompare(b.slice(7)))) {
    console.log(`  ${entry}`);
  }

  if (flags.path) {
    const method = flags.method?.toLowerCase();
    const hit = documented.some(
      entry =>
        entry.slice(7) === flags.path && (!method || entry.trimEnd().startsWith(method.toUpperCase())),
    );
    if (!hit) {
      problems.push(
        `requested ${method ? method.toUpperCase() + ' ' : ''}${flags.path} is not a registered + served route`,
      );
    } else {
      console.log(`\n✓ ${method ? method.toUpperCase() + ' ' : ''}${flags.path} is registered and served.`);
    }
  }

  if (problems.length > 0) {
    console.error(`\n✗ ${problems.length} OpenAPI mismatch(es):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }

  console.log('\n✓ Every router line has a matching registry.registerPath, and vice versa.');
}

main();
