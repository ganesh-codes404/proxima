import { cities, type City } from '#content/cities.ts';

/** The chosen town and the current time, shared by every screen. `now` is null until the page opens. */
export const place = $state<{ city: City; now: Date | null }>({ city: cities[0]!, now: null });
