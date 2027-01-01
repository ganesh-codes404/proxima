<script lang="ts" module>
	/** What to face: the first of these that is up. Passing a new object turns the view again. */
	export type Gaze = { ids: string[] };
	/** The middle of our galaxy, and the point a meteor shower seems to come from, are places too. */
	const galaxy = { ra: 266.4, dec: -29 };
	const pointNames: Record<string, string> = { galaxy: 'Middle of the galaxy', radiant: 'They come from here' };
	let openedBefore = false;
</script>

<script lang="ts">
	import { onMount, tick, untrack, type Snippet } from 'svelte';
	import { cubicInOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { tap } from '#lib/app.ts';
	import { sights } from '#content/sights.ts';
	import type { City } from '#content/cities.ts';
	import { skyDrawing, type SkyDrawing } from '#lib/draw/sky-gl.ts';
	import { aimer, type Held } from '#lib/sky/aim.ts';
	import { position } from '#lib/sky/engine.ts';
	import { globe } from '#lib/sky/globe.ts';
	import { angleTowards, awayFrom, project, type View } from '#lib/sky/projection.ts';
	import { skyTurn, starPlacer } from '#lib/sky/stars.ts';
	import { planets, stars, type ThingToSee } from '#lib/tonight/looking.ts';
	import { clock, compass, whereabouts } from '#lib/tonight/words.ts';
	import { boulders, plain } from './horizon.ts';

	type Props = {
		city: City;
		time: Date | null;
		things: ThingToSee[];
		gaze: Gaze | null;
		/** Forecast for this hour. Null means unknown, and the sky is drawn without cloud. */
		cloudPct: number | null;
		haze: number | null;
		/** Words over the top of the sky. */
		children?: Snippet;
		/** Controls under the sky. */
		tools?: Snippet;
		/** Begin under city lights, then switch them off. */
		opening?: boolean;
		/** Where meteors seem to come from, in degrees. Draws some. */
		radiant?: { ra: number; dec: number };
	};
	let { city, time, things, gaze, cloudPct, haze, children, tools, opening = false, radiant }: Props = $props();

	const RAD = Math.PI / 180;
	let width = $state(390);
	let height = $state(720);
	let textHeight = $state(0);
	let toolsHeight = $state(0);
	/** Filling the screen, with nothing else on it. */
	let full = $state(false);
	const zoom = new Tween(1, { easing: cubicInOut });

	// The open sky starts below the headline. The horizon sits near the bottom of it.
	const open = $derived({ top: full ? 0 : textHeight, size: Math.max(120, height - (full ? 0 : textHeight) - toolsHeight - 30) });
	const everyday = $derived(Math.max(Math.min(open.size * 0.69, 620), width * 0.43));
	const scale = $derived(everyday * zoom.current);
	const levelTilt = $derived((2 * Math.atan((open.size * 0.44) / (2 * scale))) / RAD);
	const lowest = $derived(full ? -levelTilt : 0); // when filling the screen you can look at the ground too
	// Looking straight up must not bring the ground behind you over the top of the screen. Boulders reach about 12 degrees.
	const highest = $derived(Math.min(90, 168 - (2 * Math.atan(Math.hypot(width / 2, open.top + open.size * 0.5) / (2 * scale))) / RAD));
	const tiltFor = (altitude: number) => Math.max(levelTilt, altitude - (2 * Math.atan((open.size * 0.3) / (2 * scale))) / RAD);

	const facing = new Tween(180, { easing: cubicInOut });
	const lift = new Tween(0, { easing: cubicInOut }); // degrees above the level view
	const view: View = $derived({
		facing: facing.current,
		tilt: Math.min(highest, levelTilt + lift.current),
		scale,
		x: width / 2,
		y: open.top + open.size * 0.5
	});

	function turnTo(azimuth: number, newLift: number, instantly = false) {
		const duration = instantly || prefersReducedMotion.current ? 0 : 900;
		const turn = ((azimuth - facing.target + 540) % 360) - 180;
		facing.set(facing.target + (turn < -180 ? turn + 360 : turn), { duration });
		lift.set(Math.max(lowest, Math.min(highest - levelTilt, newLift)), { duration });
	}
	let settled = false;
	$effect(() => {
		if (!gaze) return;
		const { ids } = gaze;
		untrack(() => {
			const there = ids.map(placeOf).find((place) => place && place.altitude > 0);
			if (!there) return;
			turnTo(there.azimuth, tiltFor(there.altitude) - levelTilt, !settled);
			settled = true;
		});
	});

	const sun = $derived(time && position('Sun', city.at, time));
	const moon = $derived(time && position('Moon', city.at, time));
	const bodies = $derived(time ? planets.map((planet) => position(planet, city.at, time)) : []);
	const placed = $derived.by(() => {
		if (!time) return [];
		const place = starPlacer(city.at, time);
		return stars.map((star) => ({ star, ...place(star.ra, star.dec) }));
	});
	const starAt = $derived(new Map(placed.map((entry) => [entry.star.id, entry])));

	/** 0 at full night, 1 in bright twilight. */
	const twilight = $derived(sun ? Math.max(0, Math.min(1, (sun.altitude + 18) / 16)) : 0);
	/** Haze fades every star. Faint ones go first in real life, but fading keeps patterns recognisable here. */
	const clarity = $derived(1 - Math.min(0.5, Math.max(0, (haze ?? 0) - 0.3) * 0.5));
	const faintest = $derived(
		4.2 - 5 * twilight - (moon && moon.altitude > 0 ? 0.5 * moon.lit : 0)
	);

	const onScreen = (p: { x: number; y: number } | null): p is { x: number; y: number } =>
		!!p && p.x > -20 && p.x < width + 20 && p.y > -20 && p.y < height + 20;

	// Stars are drawn as a few long paths, not hundreds of elements, so turning stays smooth on modest phones.
	const starPaths = $derived.by(() => {
		if (drawing !== null) return [];
		const groups = new Map<string, { size: number; colour: string; d: string }>();
		for (const { star, altitude, azimuth } of placed) {
			if (altitude < 0 || star.magnitude > faintest) continue;
			const p = project({ altitude, azimuth }, view);
			if (!onScreen(p)) continue;
			const size = Math.round(Math.max(1.3, 4.6 - star.magnitude * 0.85) * 2) / 2;
			const colour = star.colour < 0.1 ? '#d5e1ff' : star.colour < 1 ? '#fffaf0' : '#ffd9ae';
			const key = size + colour;
			const group = groups.get(key) ?? groups.set(key, { size, colour, d: '' }).get(key)!;
			group.d += `M${p.x.toFixed(1)} ${p.y.toFixed(1)}h0`;
		}
		return [...groups.entries()];
	});

	const from = $derived(radiant && time ? starPlacer(city.at, time)(radiant.ra, radiant.dec) : null);
	const placeOf = (id: string) => {
		if (id === 'Moon') return moon;
		if (id === 'galaxy') return time && starPlacer(city.at, time)(galaxy.ra, galaxy.dec);
		if (id === 'radiant') return from;
		const sight = sights.find((sight) => sight.id === id);
		return sight ? starAt.get(sight.anchor) : bodies.find(({ body }) => body === id);
	};
	const targetId = $derived(gaze?.ids.find((id) => (placeOf(id)?.altitude ?? -1) > 0));

	const patterns = $derived(
		sights
			.filter(({ id }) => things.some((thing) => thing.id === id) )
			.map((sight) => {
				const ids = [...new Set([sight.anchor, ...sight.lines.flat()])];
				const points = new Map(ids.map((id) => [id, starAt.get(id) && project(starAt.get(id)!, view)]));
				const up = ids.every((id) => (starAt.get(id)?.altitude ?? -1) > 0);
				const d = sight.lines
					.map(([a, b]) => [points.get(a), points.get(b)])
					.filter(([p, q]) => p && q)
					.map(([p, q]) => `M${p!.x.toFixed(1)} ${p!.y.toFixed(1)}L${q!.x.toFixed(1)} ${q!.y.toFixed(1)}`)
					.join('');
				return { ...sight, up, d, spots: [...points.values()].filter((p) => !!p) };
			})
			.filter(({ up, spots }) => up && spots.length > 0)
	);

	const planetColours = { Venus: '#fffbe8', Jupiter: '#ffeccb', Saturn: '#f6dda2', Mars: '#ffa476', Mercury: '#e3dcd0' } as const;
	const planetDots = $derived(
		bodies.flatMap((body) => {
			const p = body.altitude > 0 && body.magnitude < faintest + 2 ? project(body, view) : null;
			return onScreen(p)
				? [{ name: body.body, up: body.altitude, ...p, r: Math.max(3, 4.2 - body.magnitude * 0.45), colour: planetColours[body.body as keyof typeof planetColours] }]
				: [];
		})
	);

	const MOON = $derived(Math.round(24 * Math.min(3, zoom.current ** 0.8)));
	const moonDisc = $derived.by(() => {
		if (!moon || !sun || moon.altitude < -1) return null;
		const p = project(moon, view);
		if (!onScreen(p)) return null;
		const edge = (MOON * Math.abs(1 - 2 * moon.lit)).toFixed(2);
		return {
			...p,
			turn: angleTowards(moon, sun, view),
			lit: `M0 ${-MOON}A${MOON} ${MOON} 0 0 1 0 ${MOON}A${edge} ${MOON} 0 0 ${moon.lit > 0.5 ? 1 : 0} 0 ${-MOON}Z`
		};
	});

	type Label = { text: string; x: number; y: number; anchor: 'start' | 'middle' | 'end' };
	const labels = $derived.by(() => {
		const wanted = [
			...(moonDisc ? [{ text: 'Moon', ...moonDisc, gap: MOON + (targetId === 'Moon' ? 24 : 8) }] : []),
			...(target && targetId && targetId in pointNames ? [{ text: pointNames[targetId]!, x: target.x, y: target.y, gap: 29 }] : []),
			...planetDots.filter(({ up }) => up > 6).map(({ name, x, y, r }) => ({ text: name as string, x, y, gap: targetId === name ? 29 : r + 7 })),
			...patterns.map(({ name, spots }) => ({
				text: name.split(',')[0]!,
				x: spots.reduce((sum, p) => sum + p.x, 0) / spots.length,
				y: Math.max(...spots.map((p) => p.y)),
				top: Math.min(...spots.map((p) => p.y)),
				gap: 12
			}))
		];
		const taken: { left: number; right: number; y: number }[] = wanted
			.filter(({ gap }) => gap !== 12)
			.map(({ x, y, gap }) => ({ left: x - gap + 6, right: x + gap - 6, y }));
		const result: Label[] = [];
		for (const { text, x, y, gap, ...rest } of wanted) {
			const w = text.length * 8.2;
			const choices: (Label & { left: number })[] = [
				{ text, x: x + gap, y: y + 5, anchor: 'start', left: x + gap },
				{ text, x: x - gap, y: y + 5, anchor: 'end', left: x - gap - w },
				{ text, x, y: y + gap + 14, anchor: 'middle', left: x - w / 2 },
				{ text, x, y: y - gap - 4, anchor: 'middle', left: x - w / 2 }
			];
			// Patterns read best with the name below, or above if the ground is in the way.
			if ('top' in rest) choices.splice(0, 4, choices[2]!, { text, x, y: (rest.top as number) - 12, anchor: 'middle', left: x - w / 2 });
			const spot = choices.find(
				(c) =>
					c.left > 6 &&
					c.left + w < width - 6 &&
					c.y > open.top + 8 &&
					c.y < yOf(5.5) && // clear of the boulders
					taken.every((t) => c.left > t.right + 4 || c.left + w < t.left - 4 || Math.abs(c.y - 5 - t.y) > 17)
			);
			if (!spot) continue;
			taken.push({ left: spot.left, right: spot.left + w, y: spot.y - 5 });
			result.push(spot);
		}
		return result;
	});

	const target = $derived.by(() => {
		const place = targetId && placeOf(targetId);
		const p = place ? project(place, view) : null;
		return onScreen(p) ? { ...p, r: targetId === 'Moon' ? MOON + 9 : 15 } : null;
	});

	const yOf = (altitude: number) => view.y - 2 * scale * Math.tan(((altitude - view.tilt) / 2) * RAD);
	const rocks = $derived(
		boulders.flatMap(({ azimuth, outline }) => {
			const centre = project({ altitude: 0, azimuth }, view);
			if (!centre || centre.x < -80 || centre.x > width + 80 || centre.y > height + 60) return [];
			const points = outline.map((point) => project(point, view)).filter((p) => !!p);
			return [`M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`];
		})
	);
	const ground = $derived.by(() => {
		let d = '';
		for (let turn = -100; turn <= 100; turn += 2) {
			const azimuth = view.facing + turn;
			const p = project({ altitude: plain(azimuth), azimuth }, view);
			if (p && p.x > -60 && p.x < width + 60) d += `${d ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
		}
		const floor = Math.max(height, yOf(0)) + 80;
		return d && `${d}L${width + 60} ${floor}L-60 ${floor}Z`;
	});
	const signs = $derived(
		[0, 45, 90, 135, 180, 225, 270, 315].flatMap((azimuth) => {
			const p = project({ altitude: 0, azimuth }, view);
			const name = compass(azimuth);
			return onScreen(p) && p.x > 34 && p.x < width - 34 ? [{ name: name[0]!.toUpperCase() + name.slice(1), x: p.x, y: p.y + 24, main: azimuth % 90 === 0 }] : [];
		})
	);

	const direction = $derived(compass(((view.facing % 360) + 360) % 360));
	const description = $derived.by(() => {
		if (!time) return 'The night sky';
		const up = [moon!, ...bodies].filter((body) => body.altitude > 3 && body.magnitude < faintest + 2);
		const list = up.map((body) => `${body.body === 'Moon' ? 'the Moon' : body.body}, ${whereabouts(body)}`).join('; ');
		return `The sky over ${city.name} at ${clock(time)}. ${list ? `Up now: ${list}.` : 'The Moon and planets are not up.'}`;
	});

	const zoomTo = (next: number, duration = 0) => zoom.set(Math.max(1, Math.min(5, next)), { duration });

	// Dragging sideways turns the view. A vertical swipe still scrolls the page, unless the sky fills the screen.
	function dragToTurn(node: Element) {
		const fingers = new Map<number, { x: number; y: number }>();
		let apart = 0;
		const spread = () => {
			const [a, b] = [...fingers.values()];
			return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
		};
		const down = (event: Event) => {
			const { clientX: x, clientY: y, button, pointerId } = event as PointerEvent;
			if (button !== 0) return;
			fingers.set(pointerId, { x, y });
			apart = spread();
		};
		const move = (event: Event) => {
			const { clientX: x, clientY: y, pointerId } = event as PointerEvent;
			const last = fingers.get(pointerId);
			if (!last) return;
			if (!node.hasPointerCapture(pointerId)) {
				if (Math.hypot(x - last.x, y - last.y) < 6) return;
				node.setPointerCapture(pointerId);
			}
			fingers.set(pointerId, { x, y });
			if (fingers.size > 1) {
				const now = spread();
				if (full && apart) zoomTo((zoom.current * now) / apart);
				apart = now;
				return;
			}
			stopAiming();
			const degrees = 1 / (scale * RAD);
			facing.set(facing.current - ((x - last.x) * degrees) / Math.cos(Math.min(view.tilt, 70) * RAD), { duration: 0 });
			lift.set(Math.max(lowest, Math.min(highest - levelTilt, lift.current + (y - last.y) * degrees)), { duration: 0 });
		};
		const up = (event: Event) => void fingers.delete((event as PointerEvent).pointerId);
		const wheel = (event: Event) => {
			if (!full) return;
			event.preventDefault();
			zoomTo(zoom.current * Math.exp(-(event as WheelEvent).deltaY * 0.003));
		};
		node.addEventListener('pointerdown', down);
		node.addEventListener('pointermove', move);
		node.addEventListener('wheel', wheel, { passive: false });
		for (const end of ['pointerup', 'pointercancel']) node.addEventListener(end, up);
		return () => {
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('pointermove', move);
			node.removeEventListener('wheel', wheel);
			for (const end of ['pointerup', 'pointercancel']) node.removeEventListener(end, up);
		};
	}

	// Filling the screen, and following the phone as it is held up.
	let panel: HTMLElement;
	let openButton = $state<HTMLButtonElement>();
	let closeButton = $state<HTMLButtonElement>();
	let aiming = $state(false);
	let aimNote = $state('');
	let stopListening: (() => void) | null = null;
	function stopAiming() {
		if (!aiming) return;
		aiming = false;
		aimNote = '';
		stopListening?.();
		stopListening = null;
	}
	async function startAiming() {
		// Phones ask the person first. It only works straight after a tap.
		type Asks = { requestPermission?: () => Promise<'granted' | 'denied'> };
		const asks = (globalThis.DeviceOrientationEvent ?? {}) as Asks;
		const allowed = asks.requestPermission ? await asks.requestPermission().catch(() => 'denied') : 'granted';
		if (allowed !== 'granted') {
			aimNote = 'Cosmos cannot feel the phone move. Drag to look around instead.';
			return;
		}
		const aim = aimer();
		let heard = false;
		const listen = (event: DeviceOrientationEvent) => {
			const { alpha, beta, gamma } = event;
			if (alpha === null || beta === null || gamma === null) return;
			const compass = (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
			const held: Held = { alpha, beta, gamma, compass: compass ?? (event.absolute ? (360 - alpha) % 360 : null) };
			const { altitude, azimuth, foundNorth } = aim(held);
			const turn = ((((azimuth - facing.current + 540) % 360) + 360) % 360) - 180;
			const ease = heard ? 0.18 : 1;
			const steady = altitude > 80 ? 0 : 1; // straight up, "which way" stops meaning anything
			facing.set(facing.current + turn * ease * steady, { duration: 0 });
			const rise = Math.max(lowest, Math.min(highest - levelTilt, altitude - levelTilt));
			lift.set(lift.current + (rise - lift.current) * ease, { duration: 0 });
			heard = true;
			aimNote = foundNorth ? '' : 'Hold the phone flat for a moment so it can find north.';
		};
		const names = 'ondeviceorientationabsolute' in window && !asks.requestPermission ? ['deviceorientationabsolute'] : ['deviceorientation'];
		for (const name of names) window.addEventListener(name, listen as EventListener);
		stopListening = () => names.forEach((name) => window.removeEventListener(name, listen as EventListener));
		aiming = true;
		setTimeout(() => {
			if (heard || !aiming) return;
			stopAiming();
			aimNote = 'This device cannot tell how it is held. Drag to look around instead.';
		}, 1500);
	}
	async function fill() {
		tap();
		full = true;
		document.documentElement.classList.add('sky-fills-screen');
		await tick();
		closeButton?.focus({ preventScroll: true });
	}
	async function shrink() {
		stopAiming();
		aimNote = '';
		full = false;
		document.documentElement.classList.remove('sky-fills-screen');
		zoomTo(1, 400);
		lift.set(Math.max(0, lift.current), { duration: 0 });
		await tick();
		openButton?.focus({ preventScroll: true });
	}
	const canAim = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

	// Two things hide the stars: town lights and cloud. Each step takes one of them away.
	type Standing = 'city' | 'away' | 'above';
	const standings: { id: Standing; name: string }[] = [
		{ id: 'city', name: 'In the city' },
		{ id: 'away', name: 'Away from lights' },
		{ id: 'above', name: 'Above the clouds' }
	];
	let chosen = $state<Standing>('above');
	const cloudy = $derived((cloudPct ?? 0) > 10);
	const standing = $derived(chosen === 'above' && !cloudy ? 'away' : chosen);
	const town = new Tween(0, { easing: cubicInOut }); // its lights: 1 on, 0 off
	const veil = new Tween(0, { easing: cubicInOut }); // how much of the forecast cloud is drawn
	function stand(next: Standing) {
		chosen = next;
		tap('heavy');
		const instantly = prefersReducedMotion.current;
		void town.set(next === 'city' ? 1 : 0, { duration: instantly ? 0 : next === 'city' ? 900 : 2400 });
		void veil.set(next === 'above' ? 0 : 1, { duration: instantly ? 0 : next === 'above' ? 2400 : 900 });
	}

	let canvas: HTMLCanvasElement;
	/** Undefined until tried. Null if this device has to make do with the simpler sky. */
	let drawing = $state.raw<SkyDrawing | null | undefined>();
	const started = typeof performance === 'undefined' ? 0 : performance.now();
	const scene = $derived(
		time && sun && moon
			? {
					view,
					width,
					height,
					turn: skyTurn(city.at, time),
					sun,
					moon: { ...moon, globe: globe('Moon', city.at, time), radius: MOON },
					planets: bodies
						.filter(({ altitude }) => altitude > 0)
						.map((body) => ({ ...body, colour: planetTints[body.body]! })),
					city: town.current,
					cloud: ((cloudPct ?? 0) / 100) * veil.current,
					haze: haze ?? 0
				}
			: null
	);
	const planetTints: Record<string, [number, number, number]> = {
		Venus: [1, 0.98, 0.9], Jupiter: [1, 0.91, 0.78], Saturn: [1, 0.86, 0.62], Mars: [1, 0.6, 0.42], Mercury: [0.95, 0.9, 0.84]
	};
	let changes = 0;
	$effect(() => {
		void scene;
		changes++;
	});

	onMount(() => {
		drawing = skyDrawing(canvas, () => changes++);
		if (opening && !openedBefore && !prefersReducedMotion.current) {
			void town.set(1, { duration: 0 });
			void town.set(0, { duration: 3400, delay: 900 });
			void veil.set(1, { duration: 0 });
			void veil.set(0, { duration: 3200, delay: 3200 });
		}
		openedBefore = true;

		let onScreenNow = true;
		const watcher = new IntersectionObserver(([entry]) => (onScreenNow = entry!.isIntersecting));
		watcher.observe(panel);
		let frame = 0;
		let drawnAt = 0;
		let drawn = -1;
		const loop = (now: number) => {
			frame = requestAnimationFrame(loop);
			if (!onScreenNow || !scene) return;
			const still = prefersReducedMotion.current;
			// Twinkling needs no more than 30 pictures a second, which saves battery. Anything being moved is drawn at once.
			if (changes === drawn && (still || now - drawnAt < 32)) return;
			drawing?.draw({ ...scene, clock: still ? 0 : (now - started) / 1000 });
			drawn = changes;
			drawnAt = now;
		};
		frame = requestAnimationFrame(loop);
		return () => {
			cancelAnimationFrame(frame);
			watcher.disconnect();
			stopListening?.();
			drawing?.close();
			document.documentElement.classList.remove('sky-fills-screen');
		};
	});

	// Meteors, one or two at a time, always streaking away from the shower's own point in the sky.
	let meteorCount = 0;
	let meteors = $state.raw<{ id: number; d: string }[]>([]);
	$effect(() => {
		if (!radiant) return;
		let timer = 0;
		const another = () => {
			if (from) {
				const bearing = Math.random() * 360;
				const begins = 8 + Math.random() * 38;
				const ends = begins + 5 + begins * 0.35 * (0.5 + Math.random());
				const [a, b] = [begins, ends].map((distance) => awayFrom(from, bearing, distance)) as [{ altitude: number; azimuth: number }, { altitude: number; azimuth: number }];
				const [p, q] = [project(a, view), project(b, view)];
				if (a.altitude > 4 && b.altitude > 2 && onScreen(p) && onScreen(q)) {
					const [dx, dy] = [q.x - p.x, q.y - p.y];
					const size = Math.hypot(dx, dy) || 1;
					const [nx, ny] = [(-dy / size) * 1.3, (dx / size) * 1.3];
					// Thin at the tail, full at the head.
					meteors = [...meteors.slice(-3), { id: meteorCount++, d: `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${(q.x + nx).toFixed(1)} ${(q.y + ny).toFixed(1)}L${(q.x - nx).toFixed(1)} ${(q.y - ny).toFixed(1)}Z` }];
				}
			}
			timer = window.setTimeout(another, prefersReducedMotion.current ? 8000 : 350 + Math.random() * 900);
		};
		untrack(another);
		return () => clearTimeout(timer);
	});
</script>

<svelte:window onkeydown={(event) => full && event.key === 'Escape' && shrink()} />

<section class={['sky', 'stays-dark', { full, small: !children }]} bind:this={panel} bind:clientWidth={width} bind:clientHeight={height} aria-label="The sky">
	<canvas bind:this={canvas} aria-hidden="true" class={{ ready: drawing && time }}></canvas>
	<svg {width} {height} viewBox="0 0 {width} {height}" role="img" aria-label={description} class={{ ready: drawing !== undefined && time }} {@attach dragToTurn}>
		<defs>
			<linearGradient id="earth" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={yOf(1)} y2={yOf(-5)}>
				<stop offset="0" stop-color="#0a0d16" />
				<stop offset="1" stop-color="#070910" />
			</linearGradient>
			<linearGradient id="stone" x1="0" x2="0.25" y1="0" y2="1">
				<stop offset="0" stop-color="#1a1c22" />
				<stop offset="0.8" stop-color="#0b0c0f" />
			</linearGradient>
		</defs>

		{#if drawing === null}
			<defs>
				<linearGradient id="air" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={yOf(Math.min(89, view.tilt + 60))} y2={yOf(0)}>
					<stop offset="0" stop-color="color-mix(in oklab, #05070f, #1d2c60 {twilight * 100}%)" />
					<stop offset="1" stop-color="color-mix(in oklab, #1a2036, #6f7bab {twilight * 100}%)" />
				</linearGradient>
			</defs>
			<rect {width} {height} fill="url(#air)" />
			<g class="stars" opacity={clarity}>
				{#each starPaths as [key, { size, colour, d }] (key)}
					<path {d} stroke={colour} stroke-width={size} stroke-linecap="round" />
				{/each}
			</g>
			{#each planetDots as { name, x, y, r, colour } (name)}
				<circle cx={x} cy={y} {r} fill={colour} />
			{/each}
			{#if moonDisc}
				<g transform="translate({moonDisc.x} {moonDisc.y}) rotate({moonDisc.turn})">
					<circle r={MOON} fill="#2a2c30" />
					<path d={moonDisc.lit} fill="#f7f1df" />
				</g>
			{/if}
			{#if cloudPct}
				<rect {width} {height} fill="#34363b" opacity={(cloudPct / 100) * 0.72 * veil.current} />
			{/if}
		{/if}

		<g opacity={1 - 0.75 * town.current}>
			{#each patterns as { id, d } (id)}
				<path {d} class="pattern" />
			{/each}
		</g>
		{#each meteors as { id, d } (id)}<path {d} class="meteor" />{/each}

		{#if target}
			<g class="target" transform="translate({target.x} {target.y})">
				<circle r={target.r} />
				<path d="M0 {-target.r - 3}v-6M0 {target.r + 3}v6M{-target.r - 3} 0h-6M{target.r + 3} 0h6" />
			</g>
		{/if}
		{#each labels as { text, x, y, anchor } (text)}
			<text {x} {y} text-anchor={anchor}>{text}</text>
		{/each}

		<g class="rocks">
			{#each rocks as d, i (i)}<path {d} fill="url(#stone)" />{/each}
		</g>
		<path d={ground} fill="url(#earth)" />
		{#each signs as { name, x, y, main } (name)}
			<text {x} {y} text-anchor="middle" class={['sign', { main }]}>{name}</text>
		{/each}
	</svg>

	<div class="floor" style:height="{toolsHeight + 24}px"></div>
	{#if children && !full}
		<div class="words" bind:clientHeight={textHeight}>{@render children()}</div>
	{/if}

	{#if full}
		<div class="over">
			<button type="button" class="btn ghost" bind:this={closeButton} onclick={shrink}>Close</button>
			<p role="status">{aimNote || (aiming ? 'Point the back of your phone at the sky' : 'Drag to look around. Pinch to zoom.')}</p>
			{#if canAim}
				<button type="button" class="btn aim" onclick={() => (aiming ? stopAiming() : startAiming())}>{aiming ? 'Stop following' : 'Hold up to the sky'}</button>
			{/if}
		</div>
	{/if}

	<div class="tools" bind:clientHeight={toolsHeight}>
		{#if !full}
			<!-- Until it is opened, the sky is a picture with one way in: every control lives in the full view. -->
			<div class="calm">
				{#if time}<p>The sky at {clock(time)}</p>{/if}
				<button type="button" class="btn ghost" bind:this={openButton} onclick={fill}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></svg>Explore the sky
				</button>
			</div>
		{:else}
			<div class="turn">
				{#if !aiming}
					<button type="button" class="arrow" aria-label="Turn left" onclick={() => turnTo(facing.target - 40, lift.target)}>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
					</button>
				{/if}
				<p aria-live="polite"><span class="facing">Facing{' '}</span>{direction}</p>
				{#if !aiming}
					<button type="button" class="arrow" aria-label="Turn right" onclick={() => turnTo(facing.target + 40, lift.target)}>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
					</button>
				{/if}
			</div>
			{#if drawing}
				<fieldset class="lights">
					<legend class="unseen">Where you are standing</legend>
					{#each standings as { id, name } (id)}
						{#if id !== 'above' || cloudy}
							<label><input type="radio" name="lights" value={id} checked={standing === id} onchange={() => stand(id)} /><span>{name}</span></label>
						{/if}
					{/each}
				</fieldset>
			{/if}
			{@render tools?.()}
		{/if}
	</div>
</section>

<style>
	.sky {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		min-height: max(38rem, 100svh - var(--bar));
		overflow: hidden;
		background: var(--ground);
	}
	.sky.small {
		height: clamp(26rem, 74svh, 40rem);
		min-height: 0;
	}
	.sky.full {
		position: fixed;
		z-index: 5;
		inset: 0;
		min-height: 0;
	}
	canvas,
	.sky > svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0;
	}
	.sky > svg {
		cursor: grab;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
	}
	.full > svg {
		touch-action: none;
	}
	.sky > svg:active {
		cursor: grabbing;
	}
	.sky > .ready {
		opacity: 1;
		transition: opacity 1.2s ease-out;
	}
	.words,
	.over,
	.tools {
		position: relative;
		pointer-events: none;
	}
	/* Room for the horizon between the words and the tools: at least 120 px of open sky plus 30 px, see open. The
	   drawing itself fills the whole panel, behind the words too. When the words and tools are tall, as on a small
	   phone or with large text, the panel grows rather than let the horizon run under the tools. */
	.words {
		margin-bottom: 8rem;
	}
	.words :global(:is(button, a, input, label, .search)),
	.over button,
	.tools :global(:is(button, a, input, label)) {
		pointer-events: auto;
	}
	.floor {
		position: absolute;
		inset: auto 0 0;
		background: linear-gradient(transparent, var(--ground) 3rem);
		pointer-events: none;
	}
	.over {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding: calc(0.75rem + env(safe-area-inset-top)) 1.25rem 0;
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	/* The hint gets a line of its own under the buttons, rather than a narrow column between them. */
	.over p {
		order: 1;
		flex-basis: 100%;
		margin: 0;
	}
	.rocks path {
		stroke: #06070a;
		stroke-width: 0.75;
		stroke-linejoin: round;
	}
	.stars path {
		fill: none;
	}
	.pattern {
		fill: none;
		stroke: var(--text);
		stroke-opacity: 0.42;
		stroke-width: 1;
	}
	.meteor {
		fill: #f4f7ff;
		filter: drop-shadow(0 0 3px #b9ccff);
		opacity: 0;
		animation: streak 0.85s ease-out;
	}
	@keyframes streak {
		0% {
			opacity: 0;
			clip-path: inset(0 0 0 0);
		}
		25% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	text {
		fill: var(--text);
		font: 500 var(--type-footnote) var(--body);
		paint-order: stroke;
		stroke: var(--ground);
		stroke-opacity: 0.6;
		stroke-width: 3px;
	}
	.sign {
		fill: var(--faint);
		font: 500 var(--type-caption-2) var(--body);
		stroke: none;
	}
	.sign.main {
		fill: var(--quiet);
		font-size: var(--type-caption-1);
	}
	.target {
		fill: none;
		stroke: var(--accent-ink);
		stroke-width: 1.25;
	}
	.tools {
		width: 100%;
		max-width: calc(var(--page) + 2 * var(--gutter));
		margin: auto auto 0;
		padding: 0 var(--gutter) 0.75rem;
	}
	.small .tools {
		padding-bottom: 0.25rem;
	}
	.full .tools {
		padding-bottom: calc(1rem + env(safe-area-inset-bottom));
	}
	.turn {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.1rem;
		margin-inline: -0.75rem;
	}
	.turn p {
		flex: 0 1 9.5rem;
		white-space: nowrap;
		color: var(--quiet);
		font: 500 var(--type-footnote) var(--body);
		text-align: center;
	}
	.over .aim {
		flex: none;
		margin-left: auto;
		padding-inline: 0.9rem;
		white-space: nowrap;
	}
	.arrow {
		display: grid;
		flex: none;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent-ink);
	}
	.arrow svg {
		width: 1.35rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
	}
	.lights {
		display: flex;
		min-width: 0;
		margin: 0.35rem 0 0.6rem;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: var(--radius-s);
		overflow: hidden;
		background: rgb(7 9 16 / 0.55);
		backdrop-filter: blur(10px);
		-webkit-backdrop-filter: blur(10px);
	}
	.lights label {
		position: relative;
		display: grid;
		flex: 1 1 auto;
		place-items: center;
		min-height: 2.75rem;
		padding: 0 0.4rem;
		color: var(--quiet);
		font: 500 var(--type-subhead) var(--body);
		white-space: nowrap;
		cursor: pointer;
	}
	.lights input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.lights label:has(:checked) {
		color: var(--text);
		box-shadow: inset 0 0 0 1px var(--accent);
		background: var(--accent-soft);
	}
	.lights label:has(:focus-visible) {
		outline: 2px solid var(--accent-ink);
		outline-offset: 2px;
	}
	.calm {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding-block: var(--space-6) var(--space-1); /* room for the compass words under the horizon */
	}
	.calm p {
		color: var(--quiet);
		font: 500 var(--type-footnote) var(--body);
	}
	.calm .btn {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		margin-left: auto;
		white-space: nowrap;
	}
	.calm svg {
		width: 1.1rem;
		height: 1.1rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	@media (max-width: 22rem) {
		.facing {
			display: none;
		}
	}
	@media (max-width: 22rem) {
		.turn {
			margin-inline: -1rem;
		}
		.lights label {
			padding: 0 0.1rem;
			font-size: var(--type-footnote);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sky > .ready {
			transition: none;
		}
		.meteor {
			animation: none;
			opacity: 0.5;
		}
	}
</style>
