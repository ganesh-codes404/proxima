<script lang="ts">
	import { untrack } from 'svelte';
	import type { City } from '#content/cities.ts';
	import { isApp } from '#lib/app.ts';
	import { roundPoint } from '#lib/core/location.ts';
	import type { GeoPoint } from '#lib/core/contracts.ts';
	import { darkestReached, starsAt } from '#lib/home/stars.ts';
	import { darknessAtPoint, type DarknessGrid } from '#lib/map/grid.ts';
	import { defaults, rememberedStart, rememberStart, toHash } from '#lib/plan/choices.ts';
	import { byMode } from '#lib/plan/words.ts';
	import { driveTime } from '#lib/places/words.ts';
	import { airAt, hourAt } from '#lib/planner/haze.ts';
	import { monthName, phrases, sentences } from '#lib/planner/words.ts';
	import type { RegionAreas } from '#lib/regions/areas.ts';
	import { regionFiles } from '#lib/regions/files.ts';
	import { homeRegion } from '#lib/regions/regions.ts';
	import type { TravelFile } from '#lib/regions/travel.ts';
	import { clock } from '#lib/tonight/words.ts';
	import { createWeatherProvider } from '#lib/weather/client.ts';
	import { createPhoneWeatherProvider } from '#lib/weather/on-phone.ts';
	import OriginPicker from './OriginPicker.svelte';
	import StarMeter from './StarMeter.svelte';

	// How many stars you could see tonight: where you start, then the darkest areas your trips reach, so the reason
	// to travel is plain at a glance. The darkness is the planner's own, at one moment, Moon included. Region files load
	// only for towns with a darkness map, and only once this section is on the page. The start is kept on this device.

	type Props = {
		city: City;
		/** The moment the stars are worked out for, or null while tonight is still being worked out. */
		moment: Date | null;
		/** The town's forecast haze at that moment, or null where the forecast does not reach. */
		haze: number | null;
	};
	let { city, moment, haze }: Props = $props();
	const weatherProvider = isApp ? createPhoneWeatherProvider() : createWeatherProvider();

	const LONGEST = 180; // minutes: the Discover screen's own first choice, the longest trip without a stay

	const region = $derived.by(() => {
		const found = homeRegion(city.at);
		return found && found.origins.length ? found : null;
	});
	const files = $derived(region ? regionFiles(region.id) : null);
	const mode = $derived(region?.modes[0] ?? 'car');

	let originId = $state<string | null>(null);
	let areas = $state.raw<RegionAreas | null>(null);
	let grid = $state.raw<DarknessGrid | null>(null);
	let travel = $state.raw<{ group: string; file: TravelFile | null } | null>(null);
	let failed = $state(false);

	// A new town: forget the old files, read the remembered start, and load the areas and the darkness grid.
	$effect(() => {
		const [loading, home] = [files, region];
		untrack(() => {
			areas = grid = travel = null;
			failed = false;
			originId = home ? rememberedStart(home) : null;
		});
		if (!loading) return;
		let current = true;
		loading.areas().then(
			(loaded) => current && (areas = loaded),
			() => current && (failed = true)
		);
		loading
			.darkness()
			.then((darkness) => loading.grid(darkness))
			.then(
				(loaded) => current && (grid = loaded),
				() => current && (failed = true)
			);
		return () => (current = false);
	});

	const origin = $derived(region?.origins.find(({ id }) => id === originId) ?? null);

	// The travel file of the start's 10 km square, fetched when the start moves into another square.
	$effect(() => {
		const [group, loading] = [origin?.group, files];
		if (!group || !loading || untrack(() => travel?.group) === group) return;
		travel = { group, file: null };
		let current = true;
		loading.travel(group).then(
			(file) => current && (travel = { group, file }),
			() => current && (failed = true)
		);
		return () => (current = false);
	});

	const here = $derived(origin ? { name: `From ${origin.name}`, at: origin.at } : { name: `In ${city.name}`, at: city.at });
	const hereStars = $derived(grid && moment ? starsAt(darknessAtPoint(grid, here.at), here.at, moment, airAt(here.at, moment, haze, { start: true })) : null);

	// Each area's own forecast, for its haze, asked of the weather service for the area's 10 km square: never the
	// person's position. Areas without one use the haze usual for the month.
	let areaHours = $state.raw<Record<string, { time: string; haze: number | null }[] | null>>({});
	const reachedIds = $derived(origin && travel?.file && areas ? darkestReached(travel.file, areas, origin.id, mode, LONGEST, new Date()).map(({ id, at }) => ({ id, at })) : []);
	$effect(() => {
		const wanted = reachedIds.filter(({ id }) => !(id in untrack(() => areaHours)));
		for (const { id, at } of wanted) {
			areaHours = { ...untrack(() => areaHours), [id]: null };
			void weatherProvider.forecast(roundPoint(at)).then((answer) => {
				if (answer.ok) areaHours = { ...areaHours, [id]: answer.data };
			});
		}
	});
	const airOf = (id: string, at: GeoPoint) => (moment ? airAt(at, moment, hourAt(areaHours[id] ?? undefined, moment)?.haze) : null);
	const reached = $derived(origin && travel?.file && areas && moment ? darkestReached(travel.file, areas, origin.id, mode, LONGEST, moment, airOf) : []);
	const hazeNote = $derived.by(() => {
		if (!moment) return '';
		const sources = [hereStars?.air?.source, ...reached.map(({ stars }) => stars.air?.source)];
		if (sources.every((source) => source === 'forecast')) return 'Stars are dimmed by the haze forecast for that hour.';
		return `Stars are dimmed by the haze forecast for that hour, or the haze usual in ${monthName(moment)} where there is no forecast.`;
	});
	const planLink = $derived(region && origin ? `/discover#${toHash({ ...defaults(region), origin: origin.id, when: 'tonight' })}` : '/discover');
	const working = $derived(!failed && (!grid || (origin && (!travel?.file || !areas))));
</script>

<section class="stars" aria-labelledby="stars-title">
	<h2 id="stars-title">How many stars could you see tonight?</h2>
	{#if !region}
		<p>How dark the sky is around {city.name} is not known yet. Cosmos has darkness maps for Bengaluru and Hyderabad so far.</p>
	{:else}
		{#if moment}
			<p class="quiet">
				At {clock(moment)}, with the Moon where it will be then.{origin ? ` Times are ${byMode[mode]} on clear roads, without evening traffic.` : ''}
			</p>
		{/if}
		<ol>
			<li class="here">
				<h3>{here.name}</h3>
				{#if hereStars}
					<StarMeter range={hereStars.range} known={hereStars.known} large />
					<p class="quiet small">In town, nearby lights and eyes not yet used to the dark take some stars too; this counts them.</p>
				{:else if failed}
					<p class="quiet">The darkness map did not load. Check your connection and open this screen again.</p>
				{:else}
					<p class="quiet">Working it out…</p>
				{/if}
			</li>
			{#each reached as area (area.id)}
				<li>
					<div class="head">
						<h3>{area.name}</h3>
						<span class="number">{driveTime(area.minutes)}</span>
					</div>
					<p class="quiet">{sentences.darkestWithin(area.within)}</p>
					<StarMeter range={area.stars.range} known={area.stars.known} large />
					<p class="trust">{phrases.areaUnchecked}</p>
					{#each area.cautions as caution (caution)}<p class="must">{caution}</p>{/each}
				</li>
			{/each}
		</ol>
		{#if !origin}
			<div class="start">
				<p>Choose where you start, and Cosmos finds the darkest skies you can reach tonight.</p>
				<OriginPicker
					{region}
					origin={null}
					onchoose={(regionId, id) => {
						rememberStart(regionId, id);
						originId = id;
					}}
				/>
			</div>
		{:else if working}
			<p class="quiet" role="status">Finding the darkest skies you can reach…</p>
		{/if}
		{#if origin}
			<p class="go"><a class="btn" href={planLink}>Plan the trip</a></p>
		{/if}
		<p class="credit">
			{hazeNote} Darkness from the 2025 sky glow: the <a href="https://doi.org/10.5880/GFZ.1.4.2016.001">World Atlas of Artificial Night Sky Brightness</a>
			(<a href="https://doi.org/10.1126/sciadv.1600377">Falchi and others</a>, <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>),
			raised by the growth of NASA's Black Marble satellite light since 2014, and <a href="https://doi.org/10.5281/zenodo.23757708">Hotham's rule</a>
			(2026, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>) on the same light, the two ends of each range; typical haze from NASA's VIIRS Deep Blue maps. Satellites miss some LED
			light, so some places may show fewer.
		</p>
	{/if}
</section>

<style>
	.stars {
		margin-top: 3.25rem;
		padding-top: 1.1rem;
		border-top: 1px solid var(--line);
	}
	h2 {
		margin-bottom: var(--space-2);
	}
	ol {
		display: grid;
		gap: var(--space-3);
		margin: var(--space-4) 0 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	/* Where you start sits apart from where you could go: no surface, only its line of stars. */
	li.here {
		border-style: dashed;
		background: none;
	}
	/* The trip time sits beside the name, or under it when the card is too narrow for both. */
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0 var(--space-3);
	}
	.head .number {
		flex: none;
		white-space: nowrap;
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	.trust {
		justify-self: start;
	}
	.small {
		font-size: var(--type-footnote);
	}
	.must {
		color: var(--sodium);
		font-size: var(--type-subhead);
	}
	.start {
		display: grid;
		gap: var(--space-3);
		margin-top: var(--space-4);
	}
	.go {
		margin-top: var(--space-5);
	}
	.credit {
		margin-top: var(--space-4);
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	@media (min-width: 48rem) {
		ol {
			grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		}
		li.here {
			grid-column: 1 / -1;
		}
	}
</style>
