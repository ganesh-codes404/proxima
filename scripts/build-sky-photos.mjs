// Photographs of kinds of sight, for the Home screen's ways in and for the events: the Milky Way, meteors, the Moon,
// the planets and eclipses. Each was chosen by a person looking at it, and each says what it shows. NASA's are in the
// public domain (credit asked, no endorsement implied); ESO's are CC BY 4.0. They show what such a sight looks like,
// never a particular place or a particular night, and the app says so where they appear.
//
// Run by hand when the choice changes: `npm run sky-photos`. Small copies go to static/photos/sky, so the app never
// contacts NASA or Commons.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AGENT = 'CosmosSkyPhotos/1.0 (offline build script for a static stargazing site)';
const OUT = fileURLToPath(new URL('../static/photos/sky/', import.meta.url));
const MANIFEST = fileURLToPath(new URL('../src/content/sky-photos.json', import.meta.url));

const chosen = {
	'milky-way': { nasa: 'NHQ202108110001', caption: 'The Milky Way over Spruce Knob, West Virginia, during the Perseids of 2021.' },
	'dark-skies': { nasa: 'KSC-20191031-PH-GEB01_0004', caption: 'A dark sky full of stars, far from town light.' },
	meteors: { commons: 'File:Meteor showers, First Place (ann21047j).jpg', caption: 'Meteors from one shower, many exposures combined into one picture.' },
	moon: { nasa: 'MAF_20240819_SuperBlueMoon01', caption: 'A full Moon rising, orange near the horizon.' },
	planets: { nasa: 'NHQ202012220003', caption: 'Jupiter and Saturn close together low in the twilight, December 2020.' },
	'lunar-eclipse': { nasa: 'GRC-2025-C-01613', caption: 'A total eclipse of the Moon, turned red by sunlight bent through Earth’s air, March 2025.' },
	'solar-eclipse': { nasa: 'NHQ202106100012', caption: 'A partial eclipse of the Sun at sunrise, June 2021, photographed through a filter.' }
};

const plain = (html = '') => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

async function fromNasa(id) {
	const [search, files] = await Promise.all([
		fetch(`https://images-api.nasa.gov/search?nasa_id=${encodeURIComponent(id)}`).then((r) => r.json()),
		fetch(`https://images-assets.nasa.gov/image/${id}/collection.json`).then((r) => r.json())
	]);
	const data = search.collection.items[0].data[0];
	const url = files.find((f) => /~large\.jpg$/i.test(f)) ?? files.find((f) => /~orig\.jpe?g$/i.test(f));
	const credit = data.description?.match(/Credit:\s*\(?(NASA[^)\n]*)\)?/i)?.[1]?.trim().replace(/^NASA\/NASA\//, 'NASA/') ?? (data.photographer ? (/^NASA\//.test(data.photographer) ? data.photographer : `NASA/${data.photographer}`) : 'NASA');
	return { url, author: credit, licence: 'Public domain (NASA)', licenceUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/', page: `https://images.nasa.gov/details/${encodeURIComponent(id)}`, title: data.title, year: Number(data.date_created?.slice(0, 4)) || null };
}

async function fromCommons(title) {
	const url = `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', titles: title, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '1600', iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|DateTimeOriginal' })}`;
	const page = (await (await fetch(url, { headers: { 'User-Agent': AGENT } })).json()).query.pages[0];
	const info = page.imageinfo[0];
	const meta = info.extmetadata;
	return { url: info.thumburl, author: plain(meta.Artist?.value).slice(0, 90), licence: plain(meta.LicenseShortName?.value), licenceUrl: meta.LicenseUrl?.value ?? null, page: info.descriptionurl, title, year: Number(plain(meta.DateTimeOriginal?.value).match(/\b(19|20)\d{2}\b/)?.[0]) || null };
}

function save(url, name, width) {
	const folder = mkdtempSync(join(tmpdir(), 'cosmos-sky-'));
	try {
		const raw = join(folder, 'raw.jpg');
		execFileSync('curl', ['-sfL', '-m', '90', '-A', AGENT, '-o', raw, url]);
		execFileSync('cwebp', ['-quiet', '-q', '66', '-sharp_yuv', '-resize', String(width), '0', '-metadata', 'none', raw, '-o', join(OUT, name)]);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

mkdirSync(OUT, { recursive: true });
const photos = {};
for (const [key, { nasa, commons, caption }] of Object.entries(chosen)) {
	const found = nasa ? await fromNasa(nasa) : await fromCommons(commons);
	save(found.url, `${key}.webp`, 1600);
	save(found.url, `${key}-card.webp`, 720);
	const { url, ...kept } = found;
	photos[key] = { file: `/photos/sky/${key}.webp`, card: `/photos/sky/${key}-card.webp`, width: 1600, height: 1000, km: 0, caption, ...kept };
	console.log(`${key}: ${found.title} (${found.author}, ${found.licence})`);
}
writeFileSync(
	MANIFEST,
	`${JSON.stringify({ about: 'Photographs of kinds of sights, for the Home screen and the events. Chosen by hand; made by scripts/build-sky-photos.mjs.', asOf: new Date().toISOString().slice(0, 10), photos }, null, '\t')}\n`
);
