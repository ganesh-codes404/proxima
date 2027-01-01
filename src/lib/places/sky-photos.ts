import file from '#content/sky-photos.json';
import type { Photo } from './catalogue.ts';

// Photographs of kinds of sights: the Milky Way, meteors, the Moon, eclipses, planets. Each illustrates what a sight
// looks like, credited to the person who took it, and never stands in for a place (scripts/build-sky-photos.mjs).

export type SkyPhoto = Photo & { card: string; caption: string };
export type SkyPhotoKey = 'hero' | 'dark-skies' | 'meteors' | 'moon' | 'planets' | 'milky-way' | 'lunar-eclipse' | 'solar-eclipse';

const photos = (file as unknown as { photos: Partial<Record<SkyPhotoKey, SkyPhoto>> }).photos;
export const skyPhoto = (key: SkyPhotoKey): SkyPhoto | null => photos[key] ?? null;
