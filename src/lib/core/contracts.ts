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
	cloudPct: number;
	rainChancePct: number;
	haze: number | null; // aerosol optical depth
	pm25: number | null;
};
export interface WeatherProvider {
	forecast(at: RoundedPoint): Promise<Result<HourWeather[]>>;
}

export type SkyGlow = { band: 1 | 2 | 3 | 4 | 5; dataYear: number };
export interface LightPollutionProvider {
	at(point: GeoPoint): Promise<Result<SkyGlow>>;
}

export interface PlaceRepository {
	/** Published places whose checks have not expired. */
	near(cityId: string, today: Date): PublishedPlace[];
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

export type NightAccess = 'open' | 'stay-required' | 'booking-required';

type PlaceBase = {
	id: string;
	name: string;
	at: GeoPoint;
	/** Whether `at` is the place itself, or only the village or lake it belongs to. */
	pin: 'exact' | 'area';
	cityId: string;
	about: Fact<string>;
	visitorsWelcome: 'public-land' | 'private-accepts-bookings';
	/** An open area where visitors may look at the sky late at night. Being allowed to stay does not prove it. */
	openSky: Fact<boolean>;
	road: Fact<'paved' | 'rough' | 'walk-required'>;
	toilets: Fact<boolean>;
	food: Fact<boolean>;
	stay: Fact<boolean>;
	phoneSignal: Fact<'good' | 'patchy' | 'none'>;
	safetyNotes: Fact<string[]>;
	skyGlow: SkyGlow | null;
	/** From the middle of the city, on empty roads. */
	drive: { km: number; minutes: number; source: string; checkedOn: string } | null;
};
/** Will not compile unless night access is confirmed and a second person has read the evidence. */
export type PublishedPlace = PlaceBase & {
	status: 'published';
	nightAccess: Confirmed<NightAccess>;
	recheckBy: string;
	/** The day someone other than the author read the evidence, YYYY-MM-DD. */
	secondReview: string;
};
export type DraftPlace = PlaceBase & {
	status: 'draft' | 'paused' | 'rejected';
	nightAccess: Fact<NightAccess | 'closed'>;
	recheckBy?: string;
	reason?: string;
};
export type Place = PublishedPlace | DraftPlace;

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
