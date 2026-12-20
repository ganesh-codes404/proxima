import { EARTH_KM, type World } from './worlds.ts';

/** "1.3 seconds", "39 minutes", "1 hour 17 minutes". */
export function travelTime(seconds: number): string {
	if (seconds < 90) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} seconds`;
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes} minutes`;
	const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
	return `${hours} ${hours === 1 ? 'hour' : 'hours'}${rest ? ` ${rest} ${rest === 1 ? 'minute' : 'minutes'}` : ''}`;
}

export const million = (km: number) =>
	km < 1e6 ? `${(Math.round(km / 100) * 100).toLocaleString('en-IN')} km` : `${Math.round(km / 1e6).toLocaleString('en-IN')} million km`;

export function besideEarth({ widthKm }: Pick<World, 'widthKm'>): string {
	const times = widthKm / EARTH_KM;
	if (times > 1.5) return `${Math.floor(times)} Earths would fit side by side across it.`;
	if (times > 0.9) return 'It is almost the same size as Earth.';
	return `It is about ${times > 0.45 ? 'half' : times > 0.3 ? 'two fifths' : 'a quarter'} as wide as Earth.`;
}
