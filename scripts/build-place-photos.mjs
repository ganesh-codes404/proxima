// Real photographs of the places Cosmos shows: the best spots in the six states and each region's darkest areas.
// Each photo is a picture someone took near the place and shared on Wikimedia Commons under an open licence that
// allows reuse with credit (CC BY, CC BY-SA, CC0 or public domain). Nothing is invented: a place with no good photo
// within a few kilometres has none, and the app says so. The distance from the place is kept, and shown.
//
// Run by hand, a few times a year: `npm run place-photos`. It asks Commons once per place, slowly, and saves small
// copies in static/photos, so the app never contacts Commons. Photos a person has looked at and turned down are
// listed by title in scripts/place-photos-rejects.json, and a run never picks them again.
//
//   npm run place-photos                 every place
//   npm run place-photos -- --only <id>  one place, or several joined by commas
//   npm run place-photos -- --again      look again at places already done
//   npm run place-photos -- --sheet      also write a contact sheet of the picks, to look over
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spotId } from '#lib/places/ids.ts';

const API = 'https://commons.wikimedia.org/w/api.php';
const AGENT = 'CosmosPlacePhotos/1.0 (offline build script for a static stargazing site)';
const OUT = fileURLToPath(new URL('../static/photos/', import.meta.url));
const MANIFEST = fileURLToPath(new URL('../src/content/photos.json', import.meta.url));
const REJECTS = fileURLToPath(new URL('./place-photos-rejects.json', import.meta.url));
const SEARCH_M = 6000; // how far from the place a photo may be taken
const MOST = 3; // the hero and two more

const args = process.argv.slice(2);
const only = args.includes('--only') ? new Set(args[args.indexOf('--only') + 1].split(',')) : null;
const again = args.includes('--again') || !!only; // otherwise places already looked at are skipped, so a run can resume
const sheet = args.includes('--sheet');
const rejects = new Set(existsSync(REJECTS) ? JSON.parse(readFileSync(REJECTS, 'utf8')).titles : []);

const read = (path) => JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8'));
const latinName = (spot) => (/[a-z]/i.test(spot.name) ? spot.name : (spot.others.split('|').find((n) => /[a-z]/i.test(n)) ?? spot.name));

/** Every place the app can show with a picture. */
function places() {
	const list = read('../src/content/states/spots.json').spots.map((spot) => ({
		id: spotId(spot),
		name: latinName(spot),
		at: { lat: spot.lat, lon: spot.lon }
	}));
	for (const region of ['bengaluru', 'hyderabad']) {
		const { areas } = read(`../src/content/regions/${region}/areas.json`);
		for (const [id, area] of Object.entries(areas)) list.push({ id, name: `near ${area.near?.name ?? id}`, at: area.at });
	}
	return only ? list.filter(({ id }) => only.has(id)) : list;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function ask(params) {
	const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
	for (let attempt = 0; attempt < 6; attempt++) {
		const response = await fetch(url, { headers: { 'User-Agent': AGENT } }).catch(() => null);
		if (response?.ok) {
			await sleep(1200); // Commons asks automated clients to go slowly
			return response.json();
		}
		const wait = Number(response?.headers.get('retry-after')) * 1000 || 15_000 * (attempt + 1);
		console.log(`  Commons said ${response?.status ?? 'nothing'}; waiting ${Math.round(wait / 1000)} s`);
		await sleep(wait);
	}
	throw new Error(`Commons did not answer: ${url}`);
}

const plain = (html = '') =>
	html
		.replace(/<[^>]+>/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&quot;/g, '"')
		.replace(/&#0?39;/g, "'")
		.replace(/&nbsp;/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const OPEN = /^(CC BY(-SA)? \d(\.\d)?( [A-Za-z-]+)?|CC0( 1\.0)?|Public domain|PD.*|Attribution|Attribution-ShareAlike.*)$/i;
// Pictures of living things, of Earth from orbit, maps and documents, people and rooms: not a view of the place.
const NOT_A_VIEW =
	/inaturalist|\biss0|\biss\d|expedition \d|view of earth|\bmaps?\b|locator|diagram|chart|logo|\bseal\b|signature|insect|butterfl|\bmoths?\b|spider|beetle|\bbirds?\b|\baves\b|lizard|snake|\bfrogs?\b|flower|\bplants?\b|flora|fauna|fungi|mushroom|\bleaf\b|leaves|\btaxon|species|\bgenus\b|\bidols?\b|deity|interior|\binside\b|statue|sculpture|inscription|epigraph|portrait|selfie|wedding|\bbus\b|\btrain\b|vehicle|\bschool\b|hospital|document|poster|\bfood\b|\bdish\b|\bcoins?\b|\bstamps?\b|\bcrowd|\bpeople\b|\bgroup photo|close-?up|\bmacro\b|\bdogs?\b|\bcattle\b|\bcows?\b|\bgoats?\b|elephant|monkey|langur|\bdeer\b|tiger|leopard|\bbear\b|\bsignboard|\bboard\b|\bplaque\b|\bwall\b|\bpillar|\bceiling|aeroplane|airplane|\bflight|railway|\btrain\b|\bphc\b|health cent|internet|wallpaper|harbou?r|renovation|burnt|front view|\bshop|market/i;
const VIEW =
	/\bhills?\b|\bpeak\b|konda|gutta|betta|malai|\bghat|\bview|landscape|panorama|sunset|sunrise|valley|mountain|\bfort\b|\blake\b|reservoir|\bdam\b|\briver\b|forest|\bsky\b|night|\bstars?\b|milky|trek|\brock|plateau|meadow|\bfields?\b|countryside|scenery|scenic|waterfall|\bgorge|backwater|\bplains?\b|horizon|\bcliff/i;
const NIGHT = /night|\bstars?\b|milky way|astro/i;
const BINOMIAL = /^File:[A-Z][a-z]+ [a-z]+( [a-z]+)? \d{4,}\.jpe?g$/;

/** The openly licensed landscape photos near a place, best first. */
async function candidates({ at }) {
	const answer = await ask({
		action: 'query',
		generator: 'geosearch',
		ggscoord: `${at.lat}|${at.lon}`,
		ggsradius: String(SEARCH_M),
		ggsnamespace: '6',
		ggslimit: '60',
		prop: 'imageinfo|coordinates',
		coprop: 'dist',
		codistancefrompoint: `${at.lat}|${at.lon}`,
		iiprop: 'url|size|mime|extmetadata',
		iiurlwidth: '1280',
		iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Categories|ImageDescription|DateTimeOriginal|ObjectName'
	});
	const pages = answer.query?.pages ?? [];
	const found = [];
	for (const page of pages) {
		const info = page.imageinfo?.[0];
		if (!info || info.mime !== 'image/jpeg' || rejects.has(page.title)) continue;
		const { width, height } = info;
		if (width < 1200 || height < 650 || width / height < 1.25 || width / height > 2.6) continue;
		const meta = info.extmetadata ?? {};
		const licence = plain(meta.LicenseShortName?.value);
		if (!OPEN.test(licence) || /\bNC\b|\bND\b/.test(licence)) continue;
		const words = `${page.title} ${plain(meta.Categories?.value)} ${plain(meta.ImageDescription?.value)} ${plain(meta.ObjectName?.value)}`;
		if (NOT_A_VIEW.test(words) || BINOMIAL.test(page.title)) continue;
		const km = (page.coordinates?.[0]?.dist ?? SEARCH_M) / 1000;
		const views = (words.match(new RegExp(VIEW.source, 'gi')) ?? []).length;
		const year = Number(plain(meta.DateTimeOriginal?.value).match(/\b(19|20)\d{2}\b/)?.[0]) || null;
		const score = Math.min(views, 4) * 2 + (NIGHT.test(words) ? 3 : 0) - km * 0.7 + (year && year >= 2015 ? 0.5 : 0);
		if (views === 0 && km > 2) continue; // a photo that says nothing of a view must at least be close
		found.push({
			title: page.title,
			thumb: info.thumburl,
			width: info.thumbwidth,
			height: info.thumbheight,
			page: info.descriptionurl,
			author: plain(meta.Artist?.value).slice(0, 90) || 'Unknown author',
			licence,
			licenceUrl: meta.LicenseUrl?.value ?? null,
			km: Math.round(km * 10) / 10,
			year,
			score
		});
	}
	return found.toSorted((a, b) => b.score - a.score);
}

function save(url, name, width) {
	const folder = mkdtempSync(join(tmpdir(), 'cosmos-photo-'));
	try {
		const raw = join(folder, 'raw.jpg');
		execFileSync('curl', ['-sfL', '-m', '60', '-A', AGENT, '-o', raw, url]);
		execFileSync('cwebp', ['-quiet', '-q', '62', '-sharp_yuv', '-resize', String(width), '0', '-metadata', 'none', raw, '-o', join(OUT, name)]);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

function saveManifest() {
	const { places, none } = manifest;
	const file = {
		about:
			'Photographs taken near each place and shared on Wikimedia Commons under open licences. Each keeps its author, licence and how far from the place it was taken. Made by scripts/build-place-photos.mjs.',
		asOf: new Date().toISOString().slice(0, 10),
		places: Object.fromEntries(Object.entries(places).toSorted(([a], [b]) => a.localeCompare(b))),
		none: none.toSorted()
	};
	writeFileSync(MANIFEST, `${JSON.stringify(file, null, '\t')}\n`);
}

mkdirSync(OUT, { recursive: true });
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { places: {} };
const used = new Map(); // a photo already chosen as another place's main picture
const list = places();
let withPhoto = 0;
manifest.none ??= [];
for (const { photos } of Object.values(manifest.places)) used.set(photos[0].title, true);
for (const [index, place] of list.entries()) {
	if (!again && (manifest.places[place.id] || manifest.none.includes(place.id))) continue;
	const found = await candidates(place);
	// Prefer a main picture no other place uses, so neighbouring areas do not all show the same hill.
	const ranked = found.toSorted((a, b) => b.score - (used.has(b.title) ? 4 : 0) - (a.score - (used.has(a.title) ? 4 : 0)));
	const picked = [];
	for (const photo of ranked) {
		if (picked.length === MOST) break;
		if (picked.some(({ author }) => author === photo.author) && ranked.length > MOST) continue;
		picked.push(photo);
	}
	for (const old of readdirSync(OUT).filter((file) => file.startsWith(`${place.id}.`) || file.startsWith(`${place.id}-`))) rmSync(join(OUT, old));
	if (!picked.length) {
		delete manifest.places[place.id];
		if (!manifest.none.includes(place.id)) manifest.none.push(place.id);
		saveManifest();
		console.log(`${index + 1}/${list.length} ${place.id}: no photo`);
		continue;
	}
	used.set(picked[0].title, place.id);
	const photos = picked.map((photo, i) => {
		const file = i === 0 ? `${place.id}.webp` : `${place.id}-${i}.webp`;
		save(photo.thumb, file, i === 0 ? 1280 : 960);
		if (i === 0) save(photo.thumb, `${place.id}-card.webp`, 640);
		const { thumb, score, ...kept } = photo;
		return { file: `/photos/${file}`, ...kept };
	});
	manifest.places[place.id] = { name: place.name, card: `/photos/${place.id}-card.webp`, photos };
	manifest.none = manifest.none.filter((id) => id !== place.id);
	saveManifest();
	withPhoto++;
	console.log(`${index + 1}/${list.length} ${place.id}: ${photos.length} (${picked[0].title}, ${picked[0].km} km)`);
}

saveManifest();
console.log(`${withPhoto} more places have a photo; ${Object.keys(manifest.places).length} in all, ${manifest.none.length} with none.`);

if (sheet) {
	const cells = Object.entries(manifest.places)
		.filter(([id]) => !only || only.has(id))
		.map(([id, { name, photos }]) => `<figure><img src="${OUT}${photos[0].file.split('/').pop()}"><figcaption>${id}<br>${name} · ${photos[0].km} km<br>${photos[0].title.slice(5, 70)}</figcaption></figure>`)
		.join('');
	const path = join(tmpdir(), 'cosmos-photo-sheet.html');
	writeFileSync(path, `<style>body{margin:0;display:grid;grid-template-columns:repeat(6,1fr);gap:4px;font:11px sans-serif;background:#222;color:#ddd}img{width:100%;aspect-ratio:3/2;object-fit:cover}figure{margin:0}</style>${cells}`);
	console.log(`Contact sheet: ${path}`);
}
