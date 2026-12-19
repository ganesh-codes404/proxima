import type { MapProvider } from '../core/contracts.ts';

/** Free, with no key, cookies or limit, and no promise to stay up. https://openfreemap.org/tos/ */
export const openFreeMap: MapProvider = {
	tilesUrl: 'https://tiles.openfreemap.org/planet',
	lettersUrl: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf'
};
