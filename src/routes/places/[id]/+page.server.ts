import { error } from '@sveltejs/kit';
import { placesForPages } from '#lib/server/places.ts';
import type { PageServerLoad } from './$types';

export const entries = () => placesForPages.map(({ id }) => ({ id }));

export const load: PageServerLoad = ({ params }) => {
	const place = placesForPages.find(({ id }) => id === params.id);
	if (!place) error(404, 'Cosmos does not list this place');
	return { place };
};
