// Runs after every build. Fails if the finished site names a place that has not been published.
import { readdirSync, readFileSync } from 'node:fs';
import { places } from '../src/content/places.ts';

const build = new URL('../build/', import.meta.url);
const hidden = places.filter(({ status }) => status !== 'published').flatMap(({ id, name }) => [id, name]);
const files = readdirSync(build, { recursive: true, withFileTypes: true })
	.filter((file) => file.isFile() && /\.(html|js|mjs|json|css|txt)$/.test(file.name))
	.map((file) => `${file.parentPath}/${file.name}`);
if (files.length < 10) throw new Error('The build looks empty, so it could not be checked');

const leaks = files.flatMap((path) => {
	const text = `${path}\n${readFileSync(path, 'utf8')}`;
	return hidden.filter((words) => text.includes(words)).map((words) => `${words} in ${path}`);
});
if (leaks.length) {
	console.error(`Unpublished places reached the finished site:\n${leaks.join('\n')}`);
	process.exit(1);
}
console.log(`Checked ${files.length} files. No unpublished place is in the finished site.`);
