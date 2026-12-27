// Runs after every build. Fails if the finished site names a destination that has not been published:
// a candidate, a draft, or one that was paused or rejected. Or a lead from the pipeline's research files.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { destinations } from '../src/content/destinations/index.ts';
import { hiddenWords, leadWords, leaksIn } from '../src/lib/destinations/leaks.ts';

const build = new URL('../build/', import.meta.url);
const files = readdirSync(build, { recursive: true, withFileTypes: true })
	.filter((file) => file.isFile() && /\.(html|js|mjs|json|css|txt)$/.test(file.name))
	.map((file) => `${file.parentPath}/${file.name}`);
if (files.length < 10) throw new Error('The build looks empty, so it could not be checked');

const research = new URL('../research/generated/', import.meta.url);
const leads = readdirSync(research, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => new URL(`${entry.name}/leads.json`, research))
	.filter((url) => existsSync(url))
	.flatMap((url) => JSON.parse(readFileSync(url, 'utf8')).leads);

const words = [...hiddenWords(destinations), ...leadWords(leads, destinations)];
const leaks = leaksIn(files.map((path) => ({ path, text: readFileSync(path, 'utf8') })), words);
if (leaks.length) {
	console.error(`Unpublished destinations or leads reached the finished site:\n${leaks.join('\n')}`);
	process.exit(1);
}
console.log(`Checked ${files.length} files. No unpublished destination, and none of ${leads.length} leads, is in the finished site.`);
