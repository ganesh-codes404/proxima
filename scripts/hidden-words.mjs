// Prints, as JSON, what must never reach the finished site: every destination that is not published, and every lead
// not yet in the destination list, with its id, name, position and map record, and how near a place must lie to be
// taken for one. The same list scripts/check-build.mjs checks the build against. The pipeline's places step leaves out
// each map place that is one of them, and the spots step every place that shares a name with one (decision D7).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { destinations } from '../src/content/destinations/index.ts';
import { hiddenPlaces, SAME_PLACE_KM } from '../src/lib/destinations/leaks.ts';

const research = new URL('../research/generated/', import.meta.url);
const leads = readdirSync(research, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => new URL(`${entry.name}/leads.json`, research))
	.filter((url) => existsSync(url))
	.flatMap((url) => JSON.parse(readFileSync(url, 'utf8')).leads);

console.log(JSON.stringify({ sameKm: SAME_PLACE_KM, hidden: hiddenPlaces(destinations, leads) }));
