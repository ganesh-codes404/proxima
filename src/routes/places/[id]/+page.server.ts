import { error } from '@sveltejs/kit';
import { destinationsForPages } from '#lib/server/destinations.ts';
import type { PageServerLoad } from './$types';

export const entries = () => destinationsForPages.map(({ id }) => ({ id }));

export const load: PageServerLoad = ({ params }) => {
	const place = destinationsForPages.find(({ id }) => id === params.id);
	if (!place) error(404, 'Cosmos does not list this place');
	return { place };
};
