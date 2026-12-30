// Runs after every build. Fails if the finished site names a destination that has not been published:
// a candidate, a draft, or one that was paused or rejected. Or a lead from the pipeline's research files.
// One narrowing (decision D7, December 2026): a file of the place index may hold a map place that only shares a name
// with one of them, but never one lying where it lies.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { destinations } from '../src/content/destinations/index.ts';
import { hiddenPlaces, inlinedIn, isPlaceRows, leaksIn, placeLeaksIn } from '../src/lib/destinations/leaks.ts';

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

const hidden = hiddenPlaces(destinations, leads);
const words = hidden.flatMap(({ id, name }) => [id, name]);
const rowsOf = (path, text) => {
	if (!path.endsWith('.json') && !path.includes('(inlined application/json')) return null;
	try {
		const value = JSON.parse(text);
		return isPlaceRows(value) ? value : null;
	} catch {
		return null;
	}
};
const leaks = [];
let placeFiles = 0;
let inlined = 0;
const check = (path, text) => {
	const rows = rowsOf(path, text);
	if (rows) {
		placeFiles++;
		leaks.push(...placeLeaksIn(path, rows, hidden), ...leaksIn([{ path, text: '' }], words));
	} else leaks.push(...leaksIn([{ path, text }], words));
};
for (const path of files) {
	const text = readFileSync(path, 'utf8');
	check(path, text);
	// Data folded into the code as base64 is read too: a word in base64 is still in the finished site.
	for (const file of inlinedIn(path, text)) {
		inlined++;
		check(file.path, file.text);
	}
}
if (leaks.length) {
	console.error(`Unpublished destinations or leads reached the finished site:\n${leaks.join('\n')}`);
	process.exit(1);
}
console.log(`Checked ${files.length} files. No unpublished destination, and none of ${leads.length} leads, is in the finished site (${placeFiles} files of the place index checked by where each place lies; ${inlined} inlined files read too).`);
