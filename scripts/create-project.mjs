import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const skill = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const cinematic = args.includes('--cinematic');
const paper = args.includes('--paper');
const targetArg = args.find(value => !value.startsWith('--'));
if (!targetArg) throw new Error('Usage: node create-project.mjs <empty-project-directory>');
const target = path.resolve(targetArg);
await mkdir(target, { recursive: true });
if ((await readdir(target)).length) throw new Error(`Target must be empty: ${target}`);
await cp(path.join(skill, 'assets/starter'), target, { recursive: true });
if (cinematic && !paper) await cp(path.join(skill, 'assets/cinematic'), target, { recursive: true });
if (paper) await cp(path.join(skill, 'assets/paper'), target, { recursive: true });
await cp(path.join(skill, 'licenses'), path.join(target, 'licenses'), { recursive: true });
await cp(path.join(skill, 'LICENSE'), path.join(target, 'licenses/CineDeck-MIT.txt'));
await mkdir(path.join(target, 'scripts'), { recursive: true });
for (const name of ['build.mjs', 'qa.mjs', 'qa-report.mjs', 'qa-motion.mjs', 'qa-framing.mjs', 'validate-manifest.mjs']) {
  await cp(path.join(skill, 'scripts', name), path.join(target, 'scripts', name));
}
const skillPackage = JSON.parse(await readFile(path.join(skill, 'package.json'), 'utf8'));
const projectPackage = {
  name: 'cinedeck-presentation', version: skillPackage.version, private: true, type: 'module',
  scripts: { build: 'node scripts/build.mjs', qa: 'node scripts/qa.mjs', 'qa:motion': 'node scripts/qa-motion.mjs' },
  dependencies: { three: skillPackage.dependencies.three },
  devDependencies: { esbuild: skillPackage.dependencies.esbuild, playwright: skillPackage.dependencies.playwright }
};
if (cinematic || paper) projectPackage.scripts['qa:framing'] = 'node scripts/qa-framing.mjs';
if (cinematic || paper) projectPackage.scripts['qa:story'] = 'node scripts/qa-story.mjs';
if (paper) projectPackage.scripts['qa:interaction'] = 'node scripts/qa-interaction.mjs';
if (paper) projectPackage.scripts['qa:sweep'] = 'node scripts/qa-sweep.mjs';
if (paper) projectPackage.scripts['qa:view'] = 'node scripts/qa-view.mjs';
await writeFile(path.join(target, 'package.json'), `${JSON.stringify(projectPackage, null, 2)}\n`);
console.log(`Created ${target}\nNext: npm install, npm run build, npm run qa`);
