import { dev } from '$app/env';
import { destinations } from '#content/destinations/index.ts';
import type { Destination } from '#lib/core/contracts.ts';

/**
 * The destinations a page may receive. Drafts are included only by `npm run dev`, so a reviewer can see them.
 * Candidates never are. Pages are built ahead of time from this list, so an unpublished name never reaches the
 * finished site. scripts/check-build.mjs checks that after every build.
 */
export const destinationsForPages: Destination[] = destinations.filter(({ status }) => status === 'published' || (dev && status === 'draft'));
