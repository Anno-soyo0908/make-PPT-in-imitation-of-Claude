import { readFile, readdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateManifest } from './validate-manifest.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const skill = (await readFile(path.join(root, 'SKILL.md'), 'utf8')).replaceAll('\r\n', '\n');
if (!skill.startsWith('---\n') || !/^name: cinedeck$/m.test(skill) || !/^description: .+/m.test(skill)) throw new Error('Invalid skill frontmatter');
if (/\bTODO\b|\[INSERT|\[TODO/.test(skill)) throw new Error('Unfinished scaffold');
for (const match of skill.matchAll(/\]\((references\/[^)]+)\)/g)) await access(path.join(root, match[1]));
async function checkSyntax(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.name === 'node_modules') continue;
    if (entry.isDirectory()) await checkSyntax(file);
    else if (/\.(mjs|js)$/.test(file)) {
      const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
      if (result.status !== 0) throw new Error(result.stderr);
    }
  }
}
await checkSyntax(root);
validateManifest(JSON.parse(await readFile(path.join(root, 'assets/starter/presentation.json'), 'utf8')));
validateManifest(JSON.parse(await readFile(path.join(root, 'assets/cinematic/presentation.json'), 'utf8')));
validateManifest(JSON.parse(await readFile(path.join(root, 'assets/paper/presentation.json'), 'utf8')));
console.log('Skill frontmatter, reference links, script syntax and three manifests passed.');
