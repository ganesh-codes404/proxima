import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

/** True inside the phone app, false on the website. */
export const isApp = Capacitor.isNativePlatform();

/** A small tap you can feel, in the app only. */
export function tap(strength: 'light' | 'heavy' = 'light') {
	if (isApp) void Haptics.impact({ style: strength === 'heavy' ? ImpactStyle.Heavy : ImpactStyle.Light }).catch(() => {});
}
