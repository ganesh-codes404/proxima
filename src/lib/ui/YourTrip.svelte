<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { isApp } from '#lib/app.ts';
	import { loadClearNights } from '#lib/coming-up/clear-nights.ts';
	import type { Destination, Region } from '#lib/core/contracts.ts';
	import { nightOf } from '#lib/core/night.ts';
	import { defaults, fromHash, nightsFor, rememberedStart, requestFor, toHash } from '#lib/plan/choices.ts';
	import { onAppleDevice } from '#lib/plan/traffic.ts';
	import { nightName, nightsLine } from '#lib/plan/words.ts';
	import { assembleWorld, worldFor } from '#lib/plan/world.ts';
	import { plan } from '#lib/planner/plan.ts';
	import type { Exclusion, Recommendation } from '#lib/planner/types.ts';
	import type { RegionFiles } from '#lib/regions/files.ts';
	import type { Forecasts } from '#lib/weather/destinations.ts';
	import TripPlan from './TripPlan.svelte';

	// A place's own trip: the planner with only this place, for the choices made on the Plan screen. They come in
	// the address after "#", which browsers never send to a server, or from the starting point kept on this device.

	type Props = {
		spot: Destination;
		region: Region;
		/** Null where the pipeline has not made the region's files. */
		files: RegionFiles | null;
		forecasts: () => Promise<Forecasts>;
		now: Date;
		/** Where the Plan screen is, for links back to it. */
		planPath?: string;
	};
	let { spot, region, files, forecasts: askForecasts, now, planPath = '/discover' }: Props = $props();

	type Trip =
		| { kind: 'loading' }
		| { kind: 'no-planner' }
		| { kind: 'draft' }
		| { kind: 'no-start' }
		| { kind: 'no-dates' }
		| { kind: 'failed' }
		| { kind: 'problems'; problems: string[] }
		| { kind: 'none'; origin: string; nights: string; reasons: Exclusion[] }
		| { kind: 'plan'; origin: string; nights: string; recommendation: Recommendation; notice: string | null };

	let hash = $state('');
	let remembered = $state<string | null>(null);
	let onApple = $state(false);
	let trip = $state.raw<Trip>({ kind: 'loading' });
	onMount(() => {
		onApple = isApp || onAppleDevice(navigator.userAgent);
		remembered = rememberedStart(region);
		const read = () => (hash = location.hash);
		read();
		addEventListener('hashchange', read);
		return () => removeEventListener('hashchange', read);
	});

	const choices = $derived.by(() => {
		const chosen = { ...defaults(region), ...fromHash(hash, region) };
		return { ...chosen, origin: chosen.origin ?? remembered };
	});
	const planLink = $derived(`${planPath}#${toHash(choices)}`);

	// Asked once: the same forecasts serve every choice of dates.
	let asked: Promise<Forecasts> | null = null;
	const forecasts = () => (asked ??= askForecasts().catch(() => ({ forecasts: {}, missing: {} })));

	async function planTrip(): Promise<Trip> {
		if (!files || !region.origins.length) return { kind: 'no-planner' };
		if (spot.status !== 'published') return { kind: 'draft' };
		const origin = region.origins.find(({ id }) => id === choices.origin);
		if (!origin) return { kind: 'no-start' };
		const request = requestFor(choices, region, now);
		const nights = nightsFor(choices, now);
		if (!request || !nights) return { kind: 'no-dates' };
		const [travel, darkness, horizon, clearNights, found] = await Promise.all([
			files.travel(origin.group),
			files.darkness().catch(() => null),
			files.horizon().catch(() => null),
			loadClearNights().catch(() => null),
			forecasts()
		]);
		const world = assembleWorld({ region, destinations: [spot], originId: origin.id, travel, darkness, horizon, forecasts: found.forecasts, clearNights });
		const result = plan(request, worldFor(world, spot.id));
		if (!result.ok) return { kind: 'problems', problems: result.problems };
		const [recommendation] = result.recommendations;
		const context = { origin: origin.name, nights: nightsLine(nights) };
		return recommendation ? { kind: 'plan', ...context, recommendation, notice: horizon?.notice ?? null } : { kind: 'none', ...context, reasons: result.whyNot };
	}
	async function showTrip() {
		trip = { kind: 'loading' };
		trip = await planTrip().catch((): Trip => ({ kind: 'failed' }));
	}
	// Worked out again when the choices or the night change, not every minute.
	const key = $derived(`${spot.id} ${toHash(choices)} ${nightOf(now)}`);
	$effect(() => {
		void key;
		untrack(showTrip);
	});
</script>

<section aria-labelledby="your-trip">
	<h2 id="your-trip">Your trip</h2>
	{#if trip.kind === 'loading'}
		<p role="status">Working out your trip…</p>
	{:else if trip.kind === 'no-planner'}
		<p>Trip plans need starting neighbourhoods around {region.name}, which Cosmos does not have yet.</p>
	{:else if trip.kind === 'draft'}
		<p>Cosmos makes trip plans only for checked places, and this one is a draft.</p>
	{:else if trip.kind === 'no-start'}
		<p>Choose where you start, and Cosmos will plan the trip. <a href={planLink}>Choose on the Plan screen</a></p>
	{:else if trip.kind === 'no-dates'}
		<p>The dates chosen have passed or do not make sense. <a href={planLink}>Choose dates on the Plan screen</a></p>
	{:else if trip.kind === 'failed'}
		<p role="alert">The travel times did not load. Check your connection and try again.</p>
		<button type="button" class="text-button" onclick={showTrip}>Try again</button>
	{:else if trip.kind === 'problems'}
		<ul>{#each trip.problems as problem (problem)}<li>{problem}</li>{/each}</ul>
		<p><a href={planLink}>Change your choices</a></p>
	{:else if trip.kind === 'none'}
		<p>Not a good choice from {trip.origin} for {trip.nights}:</p>
		<ul>{#each trip.reasons as { night, reason }, i (i)}<li>{night ? `${nightName(night)}: ${reason}` : reason}</li>{/each}</ul>
		<p><a href={planLink}>Change your choices</a></p>
	{:else}
		<p class="quiet">From {trip.origin}, looking at {trip.nights}. <a href={planLink}>Change</a></p>
		<TripPlan recommendation={trip.recommendation} mode={choices.mode} {onApple} horizonNotice={trip.notice} />
	{/if}
</section>

<style>
	section {
		margin-top: 2.5rem;
	}
	h2 {
		margin-bottom: 0.6rem;
		font-size: var(--type-title-1);
	}
	ul {
		margin: 0.5rem 0;
		padding-left: 1.25rem;
	}
	ul + p {
		margin-top: 0.5rem;
	}
</style>
