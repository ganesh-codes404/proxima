<script lang="ts" module>
	/** What to face: the first of these that is up. Passing a new object turns the view again. */
	export type Gaze = { ids: string[] };
</script>

<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import { cubicInOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { sights } from '#content/sights.ts';
	import type { City } from '#content/cities.ts';
	import { position } from '#lib/sky/engine.ts';
	import { angleTowards, project, type View } from '#lib/sky/projection.ts';
	import { starPlacer } from '#lib/sky/stars.ts';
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
		children: Snippet;
	};
	let { city, time, things, gaze, cloudPct, haze, children }: Props = $props();

	const RAD = Math.PI / 180;
	let width = $state(390);
	let height = $state(720);
	let textHeight = $state(230);

	// The open sky starts below the headline. The horizon sits near the bottom of it.
	const open = $derived({ top: textHeight, size: Math.max(200, height - textHeight - 56) });
	const scale = $derived(Math.max(open.size * 0.69, width * 0.43));
	const levelTilt = $derived((2 * Math.atan((open.size * 0.44) / (2 * scale))) / RAD);
	const tiltFor = (altitude: number) => Math.max(levelTilt, altitude - (2 * Math.atan((open.size * 0.3) / (2 * scale))) / RAD);

	const facing = new Tween(180, { easing: cubicInOut });
	const lift = new Tween(0, { easing: cubicInOut }); // degrees above the level view
	const view: View = $derived({
		facing: facing.current,
		tilt: levelTilt + lift.current,
		scale,
		x: width / 2,
		y: open.top + open.size * 0.5
	});

	function turnTo(azimuth: number, newLift: number, instantly = false) {
		const duration = instantly || prefersReducedMotion.current ? 0 : 900;
		const turn = ((azimuth - facing.target + 540) % 360) - 180;
		facing.set(facing.target + (turn < -180 ? turn + 360 : turn), { duration });
		lift.set(Math.max(0, Math.min(90 - levelTilt, newLift)), { duration });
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

	const placeOf = (id: string) => {
		if (id === 'Moon') return moon;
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
				? [{ name: body.body, ...p, r: Math.max(3, 4.2 - body.magnitude * 0.45), colour: planetColours[body.body as keyof typeof planetColours] }]
				: [];
		})
	);

	const MOON = 17;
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
			...(moonDisc ? [{ text: 'Moon', ...moonDisc, gap: MOON + (targetId === 'Moon' ? 16 : 8) }] : []),
			...planetDots.map(({ name, x, y, r }) => ({ text: name as string, x, y, gap: targetId === name ? 22 : r + 7 })),
			...patterns.map(({ name, spots }) => ({
				text: name.split(',')[0]!,
				x: spots.reduce((sum, p) => sum + p.x, 0) / spots.length,
				y: Math.max(...spots.map((p) => p.y)),
				gap: 12
			}))
		];
		const taken: { left: number; right: number; y: number }[] = wanted
			.slice(0, (moonDisc ? 1 : 0) + planetDots.length)
			.map(({ x, y, gap }) => ({ left: x - gap + 6, right: x + gap - 6, y }));
		const result: Label[] = [];
		for (const { text, x, y, gap } of wanted) {
			const w = text.length * 8.2;
			const choices: (Label & { left: number })[] = [
				{ text, x: x + gap, y: y + 5, anchor: 'start', left: x + gap },
				{ text, x: x - gap, y: y + 5, anchor: 'end', left: x - gap - w },
				{ text, x, y: y + gap + 14, anchor: 'middle', left: x - w / 2 },
				{ text, x, y: y - gap - 4, anchor: 'middle', left: x - w / 2 }
			];
			if (gap === 12) choices.unshift(choices.splice(2, 1)[0]!); // patterns read best with the name below
			const spot = choices.find(
				(c) =>
					c.left > 6 &&
					c.left + w < width - 6 &&
					c.y > open.top + 8 &&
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
			return onScreen(p) ? [{ name: name[0]!.toUpperCase() + name.slice(1), x: p.x, y: p.y + 24, main: azimuth % 90 === 0 }] : [];
		})
	);
	const glow = $derived(sun && twilight > 0 ? project({ altitude: 0, azimuth: sun.azimuth }, view) : null);

	const direction = $derived(compass(((view.facing % 360) + 360) % 360));
	const lookingUp = $derived(lift.target > 12);
	const description = $derived.by(() => {
		if (!time) return 'The night sky';
		const up = [moon!, ...bodies].filter((body) => body.altitude > 3 && body.magnitude < faintest + 2);
		const list = up.map((body) => `${body.body === 'Moon' ? 'the Moon' : body.body}, ${whereabouts(body)}`).join('; ');
		return `The sky over ${city.name} at ${clock(time)}. ${list ? `Up now: ${list}.` : 'The Moon and planets are not up.'}`;
	});

	// Dragging sideways turns the view. A vertical swipe still scrolls the page.
	function dragToTurn(node: Element) {
		let last: { x: number; y: number } | null = null;
		const down = (event: Event) => {
			const { clientX: x, clientY: y, button } = event as PointerEvent;
			if (button === 0) last = { x, y };
		};
		const move = (event: Event) => {
			if (!last) return;
			const { clientX: x, clientY: y, pointerId } = event as PointerEvent;
			if (!node.hasPointerCapture(pointerId)) {
				if (Math.hypot(x - last.x, y - last.y) < 6) return;
				node.setPointerCapture(pointerId);
			}
			const degrees = 1 / (scale * RAD);
			facing.set(facing.current - ((x - last.x) * degrees) / Math.cos(Math.min(view.tilt, 70) * RAD), { duration: 0 });
			lift.set(Math.max(0, Math.min(90 - levelTilt, lift.current + (y - last.y) * degrees)), { duration: 0 });
			last = { x, y };
		};
		const up = () => (last = null);
		node.addEventListener('pointerdown', down);
		node.addEventListener('pointermove', move);
		for (const end of ['pointerup', 'pointercancel']) node.addEventListener(end, up);
		return () => {
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('pointermove', move);
			for (const end of ['pointerup', 'pointercancel']) node.removeEventListener(end, up);
		};
	}

	let ready = $state(false);
	onMount(() => void (ready = true));
</script>

<section class="sky" bind:clientWidth={width} bind:clientHeight={height} aria-label="The sky">
	<svg {width} {height} viewBox="0 0 {width} {height}" role="img" aria-label={description} class={{ ready: ready && time }} {@attach dragToTurn}>
		<defs>
			<linearGradient id="air" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={yOf(Math.min(89, view.tilt + 60))} y2={yOf(0)}>
				<stop offset="0" stop-color="color-mix(in oklab, #070d22, #1d2c60 {twilight * 100}%)" />
				<stop offset="0.55" stop-color="color-mix(in oklab, #0d1738, #34457f {twilight * 100}%)" />
				<stop offset="1" stop-color="color-mix(in oklab, #2a3768, #6f7bab {twilight * 100}%)" />
			</linearGradient>
			<radialGradient id="sunset">
				<stop offset="0" stop-color="#d98f78" stop-opacity="0.85" />
				<stop offset="1" stop-color="#d98f78" stop-opacity="0" />
			</radialGradient>
			<radialGradient id="moonlight">
				<stop offset="0" stop-color="#f7f1df" stop-opacity="0.32" />
				<stop offset="1" stop-color="#f7f1df" stop-opacity="0" />
			</radialGradient>
			<linearGradient id="earth" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={yOf(1)} y2={yOf(-4)}>
				<stop offset="0" stop-color="#10162a" />
				<stop offset="1" stop-color="#0b0f1c" />
			</linearGradient>
			<linearGradient id="stone" x1="0" x2="0.25" y1="0" y2="1">
				<stop offset="0" stop-color="#232c50" />
				<stop offset="0.75" stop-color="#10162a" />
			</linearGradient>
			<linearGradient id="fade" x1="0" x2="0" y1="0" y2="1">
				<stop offset="0" stop-color="#0b0f1c" stop-opacity="0" />
				<stop offset="1" stop-color="#0b0f1c" />
			</linearGradient>
		</defs>

		<rect {width} {height} fill="url(#air)" />
		{#if glow}
			<ellipse cx={glow.x} cy={glow.y} rx={scale * 1.2} ry={scale * 0.5} fill="url(#sunset)" opacity={twilight} />
		{/if}

		<g class="stars" opacity={clarity}>
			{#each patterns as { id, d } (id)}
				<path {d} class="pattern" />
			{/each}
			{#each starPaths as [key, { size, colour, d }] (key)}
				<path {d} stroke={colour} stroke-width={size} stroke-linecap="round" />
			{/each}
		</g>
		{#each planetDots as { name, x, y, r, colour } (name)}
			<circle cx={x} cy={y} r={r * 2.4} fill={colour} opacity="0.14" />
			<circle cx={x} cy={y} {r} fill={colour} />
		{/each}
		{#if moonDisc && moon}
			<circle cx={moonDisc.x} cy={moonDisc.y} r={MOON * 5} fill="url(#moonlight)" opacity={0.25 + 0.75 * moon.lit} />
			<g transform="translate({moonDisc.x} {moonDisc.y}) rotate({moonDisc.turn})">
				<circle r={MOON} fill="#414e7e" />
				<path d={moonDisc.lit} fill="#f7f1df" />
			</g>
		{/if}

		{#if cloudPct}
			<rect {width} {height} fill="#566080" opacity={(cloudPct / 100) * 0.72} />
		{/if}

		{#if target}
			<circle cx={target.x} cy={target.y} r={target.r} class="target" />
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
		<rect y={height - 56} {width} height="57" fill="url(#fade)" />
	</svg>

	<div class="words" bind:clientHeight={textHeight}>{@render children()}</div>

	<div class="turn">
		<button type="button" aria-label="Turn left" onclick={() => turnTo(facing.target - 40, lift.target)}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
		</button>
		<p aria-live="polite">Facing {direction}</p>
		<button type="button" aria-label="Turn right" onclick={() => turnTo(facing.target + 40, lift.target)}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
		</button>
		<button type="button" class="text-button" onclick={() => turnTo(facing.target, lookingUp ? 0 : 60 - levelTilt)}>
			{lookingUp ? 'Look lower' : 'Look up'}
		</button>
	</div>
</section>

<style>
	.sky {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		height: clamp(36rem, 88svh, 52rem);
		overflow: hidden;
		background: linear-gradient(#070d22, #0d1738 55%, #2a3768 92%, var(--ground));
	}
	.sky > svg {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: grab;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
	}
	.sky > svg:active {
		cursor: grabbing;
	}
	.sky > svg.ready {
		opacity: 1;
		transition: opacity 1.4s ease-out;
	}
	.words {
		position: relative;
		pointer-events: none;
	}
	.words :global(:is(button, a)) {
		pointer-events: auto;
	}
	.rocks path {
		stroke: #0b0f1c;
		stroke-width: 0.75;
		stroke-linejoin: round;
	}
	.stars path {
		fill: none;
	}
	.stars .pattern {
		stroke: #b3bbd3;
		stroke-opacity: 0.45;
		stroke-width: 1;
	}
	text {
		fill: var(--text);
		font-size: 0.9375rem;
		paint-order: stroke;
		stroke: #0a1330;
		stroke-opacity: 0.65;
		stroke-width: 3px;
	}
	.sign {
		fill: var(--quiet);
		font-size: 0.8125rem;
		stroke: none;
	}
	.sign.main {
		fill: var(--text);
		font-size: 0.9375rem;
	}
	.target {
		fill: none;
		stroke: var(--amber);
		stroke-width: 1.5;
	}
	.turn {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.25rem;
		width: 100%;
		max-width: 44rem;
		margin: 0 auto;
		padding: 0 0.6rem;
	}
	.turn p {
		min-width: 9.5rem;
		text-align: center;
	}
	.turn button:not(.text-button) {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--amber);
	}
	.turn .text-button {
		margin-left: auto;
		padding: 0 0.65rem;
	}
	.turn svg {
		width: 1.5rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	@media (prefers-reduced-motion: reduce) {
		.sky > svg.ready {
			transition: none;
		}
	}
</style>
