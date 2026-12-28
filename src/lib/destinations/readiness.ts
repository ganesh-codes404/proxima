import type { Destination } from '../core/contracts.ts';
import { problems } from './repository.ts';

// What a destination still needs before it may be published, or before a published one shows everywhere it should.
// For `npm run place-status`, which the people checking places run. Never used by the app's screens.

/** What the generated lists and the region's data hold for one destination. */
export type DataFound = {
	/** In src/content/weather-points.json. */
	weather: boolean;
	/** In pipeline/regions/published.json. */
	pipeline: boolean;
	/** Null when the region has no starting neighbourhoods, so no planner data is expected. */
	region: { darkness: boolean; horizon: boolean; originsWithTrips: number; origins: number } | null;
};

export function stillNeeded(destination: Destination, today: Date, data: DataFound): string[] {
	// The rules a published destination must pass, asked of this one as if it were published.
	const found = problems({ ...destination, status: 'published' } as Destination, today);
	if (destination.openSky.value !== true) {
		found.push('openSky: not confirmed that guests may watch the sky from an open area late at night (docs/place-checks.md, step 7)');
	}
	if (destination.status !== 'published') return found;

	if (!data.weather) found.push('weather: not listed yet. Run npm run weather-points');
	if (!data.pipeline) found.push('pipeline: not listed yet. Run npm run published-places');
	const region = data.region;
	if (region) {
		const pipeline = `Run the pipeline's destinations step: cd pipeline && uv run python -m cosmos_pipeline ${destination.regionId} destinations`;
		if (!region.darkness) found.push(`darkness: none worked out yet. ${pipeline}`);
		if (!region.horizon) found.push(`horizon: none worked out yet. ${pipeline}`);
		if (region.originsWithTrips < region.origins) {
			found.push(`trips: only ${region.originsWithTrips} of ${region.origins} starting neighbourhoods have a trip here. ${pipeline}`);
		}
	}
	return found;
}
