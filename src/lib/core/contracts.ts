// The data formats every part of Cosmos shares. Pages only ever see these.

export type GeoPoint = { lat: number; lon: number };
/** Snapped to a grid of about 10 km. Only roundPoint() in location.ts makes one. */
export type RoundedPoint = GeoPoint & { readonly __rounded: true };

export type Provenance = {
	kind: 'calculated' | 'forecast' | 'estimate' | 'published' | 'checked';
	source: string;
	url: string;
	asOf: string; // ISO time
};

export type Result<T> =
	| { ok: true; data: T; provenance: Provenance }
	| { ok: false; reason: 'offline' | 'limit-reached' | 'too-far-ahead' | 'unavailable' };

export type BodyName = 'Sun' | 'Moon' | 'Mercury' | 'Venus' | 'Mars' | 'Jupiter' | 'Saturn';
export type BodyPosition = {
	body: BodyName;
	altitude: number; // degrees above the horizon, ignoring the air's bending of light
	azimuth: number; // degrees clockwise from north
	magnitude: number; // brightness, lower is brighter
	lit: number; // share of the disc that is lit, 0 to 1
};
/** One night: noon to noon, India time. Null means it does not happen that night. */
export type Night = {
	date: string; // the evening's date, YYYY-MM-DD
	sunset: Date | null;
	darkFrom: Date | null;
	darkUntil: Date | null;
	sunrise: Date | null;
	moonrise: Date | null;
	moonset: Date | null;
	moonLit: number; // 0 to 1, at midnight
};

export interface SkyEngine {
	night(at: GeoPoint, date: string): Night;
	position(body: BodyName, at: GeoPoint, time: Date): BodyPosition;
	phases(from: Date, to: Date): Extract<SkyEvent, { kind: 'moon-phase' }>[];
	events(from: Date, to: Date, at: GeoPoint): SkyEvent[];
}

export type HourWeather = {
	time: string;
	/** Cloud, percent: the mean of the forecast models that cover the hour (the weather service asks four, named in CLOUD_MODELS). */
	cloudPct: number;
	rainChancePct: number;
	haze: number | null; // aerosol optical depth
	pm25: number | null;
	/** How many models the cloud is the mean of, and how far apart they are (highest minus lowest), when more than one. */
	cloudModels?: number;
	cloudSpreadPct?: number;
};
export interface WeatherProvider {
	forecast(at: RoundedPoint): Promise<Result<HourWeather[]>>;
}
/** src/content/weather-points.json: each published destination's 10 km weather square, by id. */
export type WeatherPoints = Record<string, { region: string; lat: number; lon: number }>;
/** Forecasts for published destinations, asked for by id or by each destination's own 10 km square. Never by the person's position. */
export interface DestinationWeatherProvider {
	forecasts(ids: string[]): Promise<Record<string, Result<HourWeather[]>>>;
}

export type SkyGlow = { band: 1 | 2 | 3 | 4 | 5; dataYear: number };
export interface LightPollutionProvider {
	at(point: GeoPoint): Promise<Result<SkyGlow>>;
}

export interface DestinationRepository {
	/** Published destinations whose checks have not expired. */
	near(regionId: string, today: Date): PublishedDestination[];
}
export interface EventRepository {
	meteorShowers(): MeteorShower[];
}
/** Background map data. Cosmos draws it in its own style, so a provider can be swapped. */
export interface MapProvider {
	tilesUrl: string;
	lettersUrl: string;
}

export type Confirmed<T> = {
	value: T;
	method: 'visited' | 'phoned' | 'official-source';
	checkedOn: string;
	sourceUrl?: string;
};
export type NotConfirmed = { value: null };
export type Fact<T> = Confirmed<T> | NotConfirmed;

/** A value Cosmos worked out from a dataset, not checked by a person. It always says where it came from. */
export type Calculated<T> = { value: T; provenance: Provenance & { kind: 'calculated' | 'estimate' } };

// Stargazing regions: everywhere a trip from one city could reasonably go. See docs/CITY_INTELLIGENCE.md

export type Mode = 'car' | 'two-wheeler';
/** In degrees. West and east are longitudes, south and north are latitudes. */
export type BoundingBox = { west: number; south: number; east: number; north: number };
/** A band of travel time, in minutes from the start. Only the last band has no end. People can choose their own. */
export type Zone = { id: 'quick' | 'outing' | 'dark' | 'destination'; fromMinutes: number; toMinutes: number | null };
/** A supported starting neighbourhood, taken from OpenStreetMap and moved to the nearest drivable road. */
export type Origin = {
	id: string;
	name: string;
	at: GeoPoint;
	/** The OpenStreetMap record it came from, such as 'node/123456'. */
	osm: string;
	/** Starting points are fetched in groups about 10 km across, so a request reveals no more than that. */
	group: string;
};
/** What one layer of a region's data was built from, so the build can be repeated exactly. */
export type DataVersion = {
	layer: string;
	source: string;
	url: string;
	version: string;
	retrieved: string; // YYYY-MM-DD
	licence: string;
	checksum: string; // 'sha256:' and 64 hex digits, of the downloaded file
};
/** The city is where a trip starts. Its boundary plays no part in where the trip may go. */
export type Region = {
	id: string; // the same as the city's id
	name: string;
	state: string;
	/** The city's own point, from GeoNames. */
	reference: GeoPoint;
	timezone: 'Asia/Kolkata';
	/** The map's area. It must lie wholly inside India, so no national border is ever on screen. Null until worked out. */
	mapBox: BoundingBox | null;
	zones: Zone[];
	modes: Mode[];
	origins: Origin[];
	data: DataVersion[];
};

// Destinations: places to stargaze, each fact either confirmed by a person or plainly not confirmed.

export type NightAccess = 'open' | 'stay-required' | 'booking-required';
export type DestinationKind = 'state-stay' | 'camp' | 'observatory' | 'viewpoint' | 'private-stay' | 'public-open-space';
/** A problem someone told us about. While it is open, the destination is hidden. Never record who reported it. */
export type Report = {
	date: string; // YYYY-MM-DD
	kind: 'access' | 'safety' | 'road' | 'sky' | 'other';
	summary: string;
	status: 'open' | 'resolved';
	outcome?: string;
};

type DestinationBase = {
	id: string;
	name: string;
	at: GeoPoint;
	/** Whether `at` is the place itself, or only the village or lake it belongs to. */
	pin: 'exact' | 'area';
	regionId: string;
	kind: DestinationKind;
	about: Fact<string>;
	visitorsWelcome: 'public-land' | 'private-accepts-bookings';
	/** When visitors may be there, India time, 24-hour clock. An `until` earlier than `from` means the next morning. */
	hours: Fact<{ from: string; until: string }>;
	/** Months it is closed, 1 for January to 12 for December. An empty list means open all year. */
	closedMonths: Fact<number[]>;
	/** An open area where visitors may look at the sky late at night. Being allowed to stay does not prove it. */
	openSky: Fact<boolean>;
	road: Fact<'paved' | 'rough' | 'walk-required'>;
	parking: Fact<'on-site' | 'roadside' | 'none'>;
	toilets: Fact<boolean>;
	food: Fact<boolean>;
	water: Fact<boolean>;
	stay: Fact<boolean>;
	phoneSignal: Fact<'good' | 'patchy' | 'none'>;
	safetyNotes: Fact<string[]>;
	/**
	 * A visit, phone call or official source saying visitors should not be out here after dark, in its words.
	 * Not confirmed means no such warning has been found. While one stands, the place is shown nowhere.
	 */
	afterDarkWarning: Fact<string>;
	/** Trees, walls or lamps that block the view, noted on a visit. A horizon worked out from elevation misses them. */
	horizonNotes: Fact<string>;
	/** What a visitor saw on a clear night with no Moon. Only a visit can confirm it. */
	skySeen: Fact<'milky-way-clear' | 'milky-way-faint' | 'milky-way-not-seen'>;
	reports: readonly Report[];
	skyGlow: Calculated<SkyGlow> | null;
	/** From the region's own point, on empty roads. Phase 2 replaces it with times from each starting neighbourhood. */
	drive: Calculated<{ km: number; minutes: number }> | null;
};
/** Will not compile unless night access is confirmed and a second person has read the evidence. */
export type PublishedDestination = DestinationBase & {
	status: 'published';
	nightAccess: Confirmed<NightAccess>;
	recheckBy: string;
	/** The day someone other than the author read the evidence, YYYY-MM-DD. */
	secondReview: string;
};
/** A candidate was found by the pipeline and nobody has looked at it. A draft is being checked. */
export type UnpublishedDestination = DestinationBase & {
	status: 'candidate' | 'draft' | 'paused' | 'rejected';
	nightAccess: Fact<NightAccess | 'closed'>;
	recheckBy?: string;
	reason?: string;
};
export type Destination = PublishedDestination | UnpublishedDestination;

export type MeteorShower = {
	id: string;
	name: string;
	/** Where Earth is on its orbit at the peak, in degrees, for the year-2000 reference. */
	peakSolarLongitudeJ2000: number;
	activeSolarLongitudeJ2000: [number, number];
	radiant: { ra: number; dec: number }; // degrees
	hourlyRate: number; // ideal-sky rate, never shown as a promise
	/**
	 * How fast the shower fades on either side of its peak: the published slope B, where the rate falls
	 * by 10^(-B) for each degree Earth travels, about a day. Left out where no figure was found.
	 */
	fadesPerDegree?: number;
	sourceUrl: string;
};

export type SkyEvent =
	| { kind: 'moon-phase'; phase: 'new' | 'first-quarter' | 'full' | 'last-quarter'; time: Date }
	| {
			kind: 'lunar-eclipse';
			type: 'penumbral' | 'partial' | 'total';
			begins: Date; // of the part people would look for
			peak: Date;
			ends: Date;
			visible: boolean; // the Moon is up for some of it
			/** While it can be seen from this place. Null if it cannot. */
			seen: { from: Date; until: Date } | null;
		}
	| {
			kind: 'solar-eclipse';
			coveredPct: number; // at the deepest point, even if the Sun is down then
			begins: Date;
			peak: Date;
			ends: Date;
			visible: boolean;
			seen: { from: Date; until: Date } | null;
			eyeSafety: true;
		}
	| {
			kind: 'meteor-shower';
			showerId: string;
			peak: Date;
			bestNight: string; // the evening's date, YYYY-MM-DD
			/** The hours of that night with the most meteors, allowing for moonlight. */
			best: { from: Date; until: Date };
			moonLit: number; // at the best moment of that night
			moonUp: boolean; // at the best moment of that night
			radiantAltitude: number; // degrees, at the best moment of that night
			/** The most meteors an hour a person could hope for, under a perfect dark sky. An upper limit, not a forecast. */
			mostPerHour: number;
		};
