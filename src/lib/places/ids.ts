// Stable names for the places Cosmos can show, used in addresses, saved lists and the photo files. A best spot is
// named by its map name and where it is, to a hundredth of a degree, so two hills that share a name stay apart. A
// dark area keeps the pipeline's own id.

export const slug = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '') || 'place';

export const spotId = ({ name, lat, lon }: { name: string; lat: number; lon: number }) =>
	`${slug(name)}-${Math.round(lat * 100)}-${Math.round(lon * 100)}`;
