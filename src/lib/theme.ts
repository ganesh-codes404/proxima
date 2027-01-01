import { isApp } from './app.ts';

// How the screens look: dark, light, or as the phone or computer is set. The choice stays on this device, under the
// key below, which src/app.html also reads before the page is drawn, so a light page never flashes dark.

export type Appearance = 'dark' | 'light' | 'device';
export type Theme = 'dark' | 'light';
export const APPEARANCE_KEY = 'cosmos:appearance';

export function storedAppearance(): Appearance {
	try {
		const value = localStorage.getItem(APPEARANCE_KEY);
		return value === 'dark' || value === 'light' ? value : 'device';
	} catch {
		return 'device';
	}
}

/** The look a choice gives, where the device prefers light or not. */
export const themeFor = (appearance: Appearance, deviceLight: boolean): Theme => (appearance === 'device' ? (deviceLight ? 'light' : 'dark') : appearance);

const deviceLight = () => matchMedia('(prefers-color-scheme: light)').matches;

/** Puts the look on the page, and returns it. */
export function applyAppearance(appearance: Appearance = storedAppearance()): Theme {
	const theme = themeFor(appearance, deviceLight());
	document.documentElement.dataset.theme = theme;
	syncStatusBar();
	return theme;
}

/** Keeps a choice on this device and shows it. "device" keeps nothing. */
export function chooseAppearance(appearance: Appearance): Theme {
	try {
		if (appearance === 'device') localStorage.removeItem(APPEARANCE_KEY);
		else localStorage.setItem(APPEARANCE_KEY, appearance);
	} catch {
		// Private browsing can refuse storage: the look still changes for this visit.
	}
	return applyAppearance(appearance);
}

let statusText: 'light' | 'dark' | null = null;
/**
 * In the phone app, the clock and battery at the top must read against what lies under them: light text over a
 * dark page or a picture of the night sky, dark text over a light page or a map. Called as the page scrolls.
 */
export function syncStatusBar() {
	if (!isApp) return;
	const under = document.elementFromPoint(innerWidth / 2, 4);
	const darkBehind = under?.closest('.stays-light') ? false : document.documentElement.dataset.theme !== 'light' || !!under?.closest('.stays-dark');
	const wanted = darkBehind ? 'light' : 'dark';
	if (wanted === statusText) return;
	statusText = wanted;
	void import('@capacitor/status-bar')
		.then(({ StatusBar, Style }) => StatusBar.setStyle({ style: darkBehind ? Style.Dark : Style.Light }))
		.catch(() => (statusText = null));
}

/** Follows the device when the choice is "device", and keeps the status bar right while scrolling. Returns a stop. */
export function watchAppearance(): () => void {
	const media = matchMedia('(prefers-color-scheme: light)');
	const changed = () => {
		if (storedAppearance() === 'device') applyAppearance('device');
	};
	let frame = 0;
	const scrolled = () => {
		if (!frame) frame = requestAnimationFrame(() => ((frame = 0), syncStatusBar()));
	};
	media.addEventListener('change', changed);
	addEventListener('scroll', scrolled, { passive: true });
	applyAppearance();
	return () => {
		media.removeEventListener('change', changed);
		removeEventListener('scroll', scrolled);
		cancelAnimationFrame(frame);
	};
}
