// Writes src/app/room/role-icons.ts: the drawings of the Lucide icons that the
// roles of the server name, and only those, so that the page need not carry all
// of Lucide. Run it with `npm run icons` after giving a role a new icon.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const roleset = join(here, '../../backend/internal/roleset');
const out = join(here, '../src/app/room/role-icons.ts');

const names = new Set();
for (const set of ['sternwarte', 'werwoelfe', 'mafia']) {
  const { roles } = JSON.parse(readFileSync(join(roleset, `${set}.json`), 'utf8'));
  for (const role of roles) if (role.icon) names.add(role.icon);
}
for (const icon of Object.values(
  JSON.parse(readFileSync(join(roleset, 'botc_icons.json'), 'utf8')),
)) {
  names.add(icon);
}

// Each icon of the package is a class with its drawing in a static field.
const bundle = readFileSync(createRequire(import.meta.url).resolve('@lucide/angular'), 'utf8');
const drawings = new Map();
for (const [, literal] of bundle.matchAll(
  /static icon = (\{\n\t\tname: "[a-z0-9-]+",[\s\S]*?\n\t\});/g,
)) {
  const icon = Function(`return ${literal}`)();
  drawings.set(icon.name, icon.node);
}

const missing = [...names].filter((name) => !drawings.has(name));
if (missing.length) {
  console.error(`Lucide has no icon named ${missing.join(', ')}.`);
  process.exit(1);
}

const sorted = [...names].sort();
const lines = sorted.map((name) => `  '${name}': ${JSON.stringify(drawings.get(name))},`);
writeFileSync(
  out,
  `// Written by scripts/role-icons.mjs from the role sets of the server: run \`npm run icons\`.
// The drawings are those of Lucide (https://lucide.dev), under the ISC license.
import type { LucideIconNode } from '@lucide/angular';

/** The drawings of the icons that roles have, by name. */
export const ROLE_ICONS: Readonly<Record<string, LucideIconNode[]>> = {
${lines.join('\n')}
};
`,
);
console.log(`${sorted.length} icons written to ${out}`);
