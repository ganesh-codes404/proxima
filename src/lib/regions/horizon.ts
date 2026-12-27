/**
 * What the pipeline writes to src/content/regions/<id>/horizon.json: how high the land stands in every direction
 * around each destination. See pipeline/cosmos_pipeline/horizon.py and terrain.py.
 *
 * The heights come from Copernicus DEM GLO-30. Wherever the app shows anything made from them, it must also show
 * the file's notice, and its disclaimer wherever it states its terms (the Copernicus WorldDEM-30 licence, Article 6).
 */
export type RegionHorizon = {
	notice: string;
	disclaimer: string;
	method: string;
	eyeM: number;
	destinations: Record<string, HorizonAt>;
};

export type HorizonAt = {
	/** Metres above the EGM2008 geoid, where an observer stands. */
	groundM: number;
	/** 360 angles in degrees: degrees[0] is north, degrees[90] east. Each is the highest land within half a degree either side. */
	degrees: number[];
	/** The highest point of the horizon, its direction, and how far away the land is that sets it. */
	highest: { degrees: number; toward: number; km: number };
	/** How far out land was read. Beyond this, not even the highest land in the region could change the horizon. */
	lookedKm: number;
};

/** The horizon's height in degrees, in a direction given in degrees from north: the whole degree it falls in. */
export function horizonToward({ degrees }: HorizonAt, direction: number): number {
	const whole = Math.round(direction);
	const height = degrees[((whole % 360) + 360) % 360];
	if (height === undefined || degrees.length !== 360) throw new Error('A horizon profile needs one value for each of the 360 directions');
	return height;
}
