// Builds src/content/major-cities.json: the major cities of the six states, to start from. npm run major-cities
//
// Chosen by hand: each state's capital and its largest cities by the 2011 census's urban totals, the latest count
// India has (the next census is under way). GeoNames' own order is not used: it ranks suburbs and taluks among
// cities. Positions and former names come from src/content/towns.json (GeoNames, CC BY 4.0); the names shown are
// the ones in use today.
import { readFile, writeFile } from 'node:fs/promises';

const CHOSEN = [
	["Telangana", [[1269843, "Hyderabad"], [1252948, "Warangal"], [1261258, "Nizamabad"], [1267755, "Karimnagar"], [1267076, "Khammam"], [1258662, "Ramagundam"], [1264407, "Mahabubnagar"], [1262067, "Nalgonda"]]],
	["Andhra Pradesh", [[1253102, "Visakhapatnam"], [1253184, "Vijayawada"], [1270668, "Guntur"], [1261529, "Nellore"], [1265491, "Kurnool"], [1258932, "Rajamahendravaram"], [1268561, "Kakinada"], [1254360, "Tirupati"], [1273800, "Kadapa"], [1278672, "Anantapur"], [12261477, "Amaravati"]]],
	["Karnataka", [[1277333, "Bengaluru"], [1262321, "Mysuru"], [1269920, "Hubballi"], [1263780, "Mangaluru"], [1276533, "Belagavi"], [1270752, "Kalaburagi"], [1273368, "Davangere"], [1276509, "Ballari"], [1256515, "Shivamogga"], [1254089, "Tumakuru"], [1275701, "Vijayapura"]]],
	["Tamil Nadu", [[1264527, "Chennai"], [1273865, "Coimbatore"], [1264521, "Madurai"], [1254388, "Tiruchirappalli"], [1257629, "Salem"], [1254348, "Tiruppur"], [1254361, "Tirunelveli"], [1253286, "Vellore"], [1272013, "Erode"], [8629640, "Thoothukudi"], [1254649, "Thanjavur"]]],
	["Maharashtra", [[1275339, "Mumbai"], [1259229, "Pune"], [1262180, "Nagpur"], [1261731, "Nashik"], [1278149, "Chhatrapati Sambhajinagar"], [1256436, "Solapur"], [1266285, "Kolhapur"], [1278718, "Amravati"], [1261977, "Nanded"], [1254661, "Thane"], [1257416, "Sangli"], [1269407, "Jalgaon"], [1279105, "Akola"]]],
	["Kerala", [[1254163, "Thiruvananthapuram"], [1273874, "Kochi"], [1265873, "Kozhikode"], [1254187, "Thrissur"], [1259091, "Kollam"], [1274987, "Kannur"], [1260728, "Palakkad"], [1278985, "Alappuzha"], [1265911, "Kottayam"]]]
];
// Names changed by the state, shown with the old name for search.
const RENAMED = { 'Chhatrapati Sambhajinagar': 'Aurangabad', Rajamahendravaram: 'Rajahmundry', Thoothukudi: 'Tuticorin', Tumakuru: 'Tumkur', Ballari: 'Bellary', Vijayapura: 'Bijapur', Shivamogga: 'Shimoga', Kalaburagi: 'Gulbarga', Belagavi: 'Belgaum', Hubballi: 'Hubli', Mangaluru: 'Mangalore', Mysuru: 'Mysore', Bengaluru: 'Bangalore' };

const towns = JSON.parse(await readFile(new URL('../src/content/towns.json', import.meta.url), 'utf8'));
const byId = new Map(towns.map((row) => [row[0], row]));
const cities = CHOSEN.flatMap(([state, list]) =>
	list.map(([id, name]) => {
		const row = byId.get(id);
		if (!row || row[2] !== state) throw new Error(`GeoNames ${id} (${name}) is not in towns.json under ${state}`);
		const former = RENAMED[name] ?? row[5];
		const slug = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z]+/g, '-');
		return { id: slug, name, state, at: { lat: row[3], lon: row[4] }, ...(former && former !== name ? { formerName: former } : {}), geonames: id };
	})
);
const ids = new Set(cities.map(({ id }) => id));
if (ids.size !== cities.length) throw new Error('Two cities share an id');
await writeFile(
	new URL('../src/content/major-cities.json', import.meta.url),
	JSON.stringify({ about: 'Made by scripts/build-major-cities.mjs. Positions: GeoNames (https://www.geonames.org/), CC BY 4.0.', cities }, null, '\t') + '\n'
);
console.log(`Wrote ${cities.length} cities in ${CHOSEN.length} states.`);
