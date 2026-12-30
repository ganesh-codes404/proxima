// Prints, as JSON, the words that must never reach the finished site: the id and name of every destination that is
// not published, and of every lead not yet in the destination list. The same list scripts/check-build.mjs checks the
// build against. The pipeline's places step leaves out every place whose name holds one of them (decision D7).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { destinations } from '../src/content/destinations/index.ts';
import { hiddenWords, leadWords } from '../src/lib/destinations/leaks.ts';

const research = new URL('../research/generated/', import.meta.url);
const leads = readdirSync(research, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => new URL(`${entry.name}/leads.json`, research))
	.filter((url) => existsSync(url))
	.flatMap((url) => JSON.parse(readFileSync(url, 'utf8')).leads);

console.log(JSON.stringify([...hiddenWords(destinations), ...leadWords(leads, destinations)]));
