// Writes src/app/room/lucide-icons.ts: the drawings of all Lucide icons, so
// that every role set can name any of them. The page loads the file only when
// a token first shows an icon. Run it with `npm run icons` after updating
// @lucide/angular. It also checks that the role sets of the server name only
// icons that Lucide has.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const roleset = join(here, '../../backend/internal/roleset');
const out = join(here, '../src/app/room/lucide-icons.ts');

// Each icon of the package is a class with its drawing in a static field.
const bundle = readFileSync(createRequire(import.meta.url).resolve('@lucide/angular'), 'utf8');
const drawings = {};
for (const [, literal] of bundle.matchAll(
  /static icon = (\{\n\t\tname: "[a-z0-9-]+",[\s\S]*?\n\t\});/g,
)) {
  const icon = Function(`return ${literal}`)();
  // The keys only help React tell the parts apart.
  drawings[icon.name] = icon.node.map(([tag, { key, ...attrs }]) => [tag, attrs]);
}

const used = new Set();
for (const set of ['sternwarte', 'vampire', 'mafia']) {
  const { roles } = JSON.parse(readFileSync(join(roleset, `${set}.json`), 'utf8'));
  for (const role of roles) if (role.icon) used.add(role.icon);
}
for (const icon of Object.values(
  JSON.parse(readFileSync(join(roleset, 'botc_icons.json'), 'utf8')),
)) {
  used.add(icon);
}
const missing = [...used].filter((name) => !drawings[name]);
if (missing.length) {
  console.error(`Lucide has no icon named ${missing.join(', ')}.`);
  process.exit(1);
}

const sorted = Object.fromEntries(
  Object.keys(drawings)
    .sort()
    .map((name) => [name, drawings[name]]),
);
writeFileSync(
  out,
  `// Written by scripts/role-icons.mjs from @lucide/angular: run \`npm run icons\`.
// The drawings are those of Lucide (https://lucide.dev), under the ISC license.
import type { LucideIconNode } from '@lucide/angular';

/** The drawings of all Lucide icons, by name. */
export const LUCIDE_ICONS: Readonly<Record<string, LucideIconNode[]>> = JSON.parse(
  ${JSON.stringify(JSON.stringify(sorted))},
);
`,
);
console.log(`${Object.keys(sorted).length} icons written to ${out}`);
