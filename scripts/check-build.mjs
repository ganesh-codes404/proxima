// Runs after every build. Fails if the finished site names a destination that has not been published:
// a candidate, a draft, or one that was paused or rejected.
import { readdirSync, readFileSync } from 'node:fs';
import { destinations } from '../src/content/destinations/index.ts';
import { hiddenWords, leaksIn } from '../src/lib/destinations/leaks.ts';

const build = new URL('../build/', import.meta.url);
const files = readdirSync(build, { recursive: true, withFileTypes: true })
	.filter((file) => file.isFile() && /\.(html|js|mjs|json|css|txt)$/.test(file.name))
	.map((file) => `${file.parentPath}/${file.name}`);
if (files.length < 10) throw new Error('The build looks empty, so it could not be checked');

const leaks = leaksIn(files.map((path) => ({ path, text: readFileSync(path, 'utf8') })), hiddenWords(destinations));
if (leaks.length) {
	console.error(`Unpublished destinations reached the finished site:\n${leaks.join('\n')}`);
	process.exit(1);
}
console.log(`Checked ${files.length} files. No unpublished destination is in the finished site.`);
