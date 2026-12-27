import type { Destination } from '#lib/core/contracts.ts';
import { hyderabad } from './hyderabad.ts';

// Every destination, one file per region. Bengaluru has none yet: its leads are in research/candidates-bengaluru.md
// and become drafts only once someone starts checking them. Only src/lib/server/destinations.ts may read this list.

export const destinations: Destination[] = [...hyderabad];
