import type { Calculated, Confirmed, Destination, SkyGlow } from '#lib/core/contracts.ts';

// Hyderabad's destinations. A draft never reaches the finished site. `npm run dev` shows drafts, clearly marked, for review.
// To publish one: a second person reads the evidence in docs/reviews/, then sets `status: 'published'` and
// `secondReview`. Rules: docs/place-checks.md

const unknown = { value: null } as const;

/** A fact read on an official page on 19 December 2026. */
const official = <T extends string | boolean | string[]>(value: T, sourceUrl: string): Confirmed<T> => ({
	value,
	method: 'official-source',
	checkedOn: '2026-12-19',
	sourceUrl
});
const FOREST = 'https://deccanwoodsandtrails.com';
const HOTELS = 'https://tourism.telangana.gov.in/all-hotels';

/** Read from the 2025 sky glow with `npm run sky-glow` on 30 December 2026. */
const glow = (band: SkyGlow['band']): Calculated<SkyGlow> => ({
	value: { band, dataYear: 2025 },
	provenance: {
		kind: 'calculated',
		source: 'The 2025 sky glow: the World Atlas of Artificial Night Sky Brightness, 2015 (Falchi and others), raised by the growth of NASA Black Marble satellite light from 2014 to 2025',
		url: 'https://doi.org/10.5880/GFZ.1.4.2016.001',
		asOf: '2026-12-30'
	}
});
/** Asked once, on 19 December 2026, from the middle of Hyderabad, for empty roads. */
const drive = (km: number, minutes: number): Calculated<{ km: number; minutes: number }> => ({
	value: { km, minutes },
	provenance: {
		kind: 'estimate',
		source: 'OSRM by FOSSGIS, with OpenStreetMap data, for empty roads from the middle of the city',
		url: 'https://routing.openstreetmap.de/about.html',
		asOf: '2026-12-19'
	}
});

const draft = {
	regionId: 'hyderabad',
	status: 'draft',
	visitorsWelcome: 'public-land',
	recheckBy: '2027-06-19',
	hours: unknown,
	closedMonths: unknown,
	openSky: unknown,
	road: unknown,
	parking: unknown,
	toilets: unknown,
	food: unknown,
	water: unknown,
	phoneSignal: unknown,
	safetyNotes: unknown,
	afterDarkWarning: unknown,
	horizonNotes: unknown,
	skySeen: unknown,
	reports: []
} as const;
const stateHotel = {
	...draft,
	kind: 'state-stay',
	nightAccess: official('stay-required', HOTELS),
	stay: official(true, HOTELS)
} as const;

export const hyderabad: Destination[] = [
	{
		...draft,
		id: 'forest-trek-park',
		name: 'Forest Trek Park, Manchirevula',
		at: { lat: 17.37697, lon: 78.35379 },
		pin: 'area',
		kind: 'camp',
		about: official('A night camp in tents every Saturday, run by the state forest corporation.', `${FOREST}/product/nature-camp/`),
		nightAccess: official('booking-required', `${FOREST}/product/nature-camp/`),
		stay: official(true, `${FOREST}/product/nature-camp/`),
		skyGlow: glow(5),
		drive: drive(15, 19)
	},
	{
		...draft,
		id: 'the-breeze-ananthagiri',
		name: 'The Breeze, Ananthagiri Hills',
		at: { lat: 17.32283, lon: 77.86186 },
		pin: 'area',
		kind: 'camp',
		about: official('Tents in the hills, with a bonfire and dinner after dark. Run by the state forest corporation.', `${FOREST}/the-breeze-at-vikarabad/`),
		nightAccess: official('stay-required', `${FOREST}/the-breeze-at-vikarabad/`),
		stay: official(true, `${FOREST}/the-breeze-at-vikarabad/`),
		food: official(true, `${FOREST}/the-breeze-at-vikarabad/`),
		skyGlow: glow(3),
		drive: drive(74, 66)
	},
	{
		...stateHotel,
		id: 'haritha-ananthagiri',
		name: 'Haritha Valley View Resort, Ananthagiri Hills',
		at: { lat: 17.31201, lon: 77.87549 },
		pin: 'exact',
		about: official('A state-run resort in the hills that holds campfires.', 'https://vikarabad.telangana.gov.in/where-to-stay/'),
		skyGlow: glow(3),
		drive: drive(76, 69)
	},
	{
		...draft,
		id: 'munnanur-jungle-resort',
		name: 'Munnanur Jungle Resort, Amrabad',
		at: { lat: 16.3755, lon: 78.7571 },
		pin: 'exact',
		kind: 'state-stay',
		about: official('Twelve rooms by a tiger reserve, with an evening bonfire. Run by the state forest corporation.', `${FOREST}/munnanur-jungle-resort-on-the-tigers-trail/`),
		nightAccess: official('stay-required', `${FOREST}/munnanur-jungle-resort-on-the-tigers-trail/`),
		stay: official(true, `${FOREST}/munnanur-jungle-resort-on-the-tigers-trail/`),
		food: official(true, `${FOREST}/munnanur-jungle-resort-on-the-tigers-trail/`),
		safetyNotes: official(
			['Leopards, tigers and wild dogs live in this reserve.', 'A guide is required for every trek and safari.'],
			`${FOREST}/munnanur-jungle-resort-on-the-tigers-trail/`
		),
		skyGlow: glow(3),
		drive: drive(137, 116)
	},
	{
		...draft,
		id: 'domalapenta',
		name: 'Domalapenta rooms, Amrabad',
		at: { lat: 16.1051, lon: 78.8969 },
		pin: 'area',
		kind: 'state-stay',
		about: official('Rooms above the Krishna river, some with a balcony or a rooftop. Run by the tiger reserve.', 'https://amrabadtigerreserve.com/domalapenta-akkamaha-devi-stay-package-2/'),
		nightAccess: official('stay-required', 'https://amrabadtigerreserve.com/domalapenta-akkamaha-devi-stay-package-2/'),
		stay: official(true, 'https://amrabadtigerreserve.com/domalapenta-akkamaha-devi-stay-package-2/'),
		safetyNotes: official(['This stay is in a tiger reserve.'], 'https://amrabadtigerreserve.com/domalapenta-akkamaha-devi-stay-package-2/'),
		skyGlow: glow(3),
		drive: drive(188, 152)
	},
	{
		...stateHotel,
		id: 'vijay-vihar',
		name: 'Vijay Vihar, Nagarjuna Sagar',
		at: { lat: 16.61097, lon: 79.29645 },
		pin: 'exact',
		about: official('A state-run hotel at Nagarjuna Sagar.', HOTELS),
		skyGlow: glow(3),
		drive: drive(161, 133)
	},
	{
		...stateHotel,
		id: 'singoor',
		name: 'Singoor state hotel',
		at: { lat: 17.75607, lon: 77.94068 },
		pin: 'area',
		about: official('A state-run hotel at Singoor.', HOTELS),
		skyGlow: glow(3),
		drive: drive(91, 82)
	},
	{
		...stateHotel,
		id: 'haritha-edupayala',
		name: 'Haritha Hotel, Edupayala',
		at: { lat: 18.0144, lon: 78.1631 },
		pin: 'area',
		about: official('A state-run hotel at Edupayala.', HOTELS),
		skyGlow: glow(3),
		drive: drive(88, 82)
	},
	{
		...stateHotel,
		id: 'haritha-ranganayak-sagar',
		name: 'Haritha Hotel, Ranganayak Sagar',
		at: { lat: 18.1529, lon: 78.8805 },
		pin: 'area',
		about: official('A state-run hotel at Ranganayak Sagar.', HOTELS),
		skyGlow: glow(3),
		drive: drive(113, 116)
	}
];
