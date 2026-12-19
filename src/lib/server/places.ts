import { dev } from '$app/env';
import { places } from '#content/places.ts';
import type { Place } from '#lib/core/contracts.ts';

/**
 * The places a page may receive. Drafts are included only by `npm run dev`, so a reviewer can see them.
 * Pages are built ahead of time from this list, so a draft's name never reaches the finished site.
 */
export const placesForPages: Place[] = places.filter(({ status }) => status === 'published' || (dev && status === 'draft'));
