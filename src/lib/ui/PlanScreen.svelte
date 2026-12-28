<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import type { Destination, Region } from '#lib/core/contracts.ts';
	import { addDays, nightOf } from '#lib/core/night.ts';
	import type { RegionDarkness } from '#lib/map/darkness.ts';
	import {
		defaults,
		eventsWithin,
		FURTHEST_DAYS,
		fromHash,
		longestChoices,
		nightsFor,
		PLAIN_GOALS,
		rememberedStart,
		rememberStart,
		requestFor,
		toHash,
		type Choices,
		type When
	} from '#lib/plan/choices.ts';
	import * as words from '#lib/plan/words.ts';
	import { assembleWorld } from '#lib/plan/world.ts';
	import { plan } from '#lib/planner/plan.ts';
	import { PLAN_RULES } from '#lib/planner/rules.ts';
	import { pinsFor } from '#lib/places/near.ts';
	import type { RegionFiles } from '#lib/regions/files.ts';
	import type { RegionHorizon } from '#lib/regions/horizon.ts';
	import { reachAreas, routeOf, type TravelFile, type Zones } from '#lib/regions/travel.ts';
	import type { Forecasts } from '#lib/weather/destinations.ts';
	import DraftNote from './DraftNote.svelte';
	import GlowCaption from './GlowCaption.svelte';
	import OriginPicker from './OriginPicker.svelte';
	import PlanMap from './PlanMap.svelte';
	import PlanResults from './PlanResults.svelte';

	type Props = {
		region: Region;
		/** The region's destinations that pages may show: published ones, and drafts while developing. */
		destinations: Destination[];
		files: RegionFiles;
		/** Forecasts for every published destination of the region. */
		forecasts: () => Promise<Forecasts>;
		now: Date;
		/** A starting point chosen in another region, with "Use my location". */
		onregion: (regionId: string) => void;
		/** The address of a place's own page, carrying the choices after "#". */
		placeLink?: (id: string, hash: string) => string;
	};
	let { region, destinations, files, forecasts: askForecasts, now, onregion, placeLink = (id, hash) => `/plan/${id}#${hash}` }: Props = $props();

	// Read once: this screen is only ever drawn in the browser, after the clock has started.
	const start = untrack(() => {
		const chosen = { ...defaults(region), ...fromHash(location.hash, region) };
		return { ...chosen, origin: chosen.origin ?? rememberedStart(region) };
	});
	let choices = $state<Choices>(start);
	let chosen = $state<string | null>(null);

	type Loaded<T> = { value: T | null; done: boolean };
	const nothing = { value: null, done: false };
	let darkness = $state.raw<Loaded<RegionDarkness>>(nothing);
	let horizon = $state.raw<Loaded<RegionHorizon>>(nothing);
	let clearNights = $state.raw<Loaded<ClearNights>>(nothing);
	let forecasts = $state.raw<Loaded<Forecasts>>(nothing);
	let travel = $state.raw<{ group: string; file: TravelFile | null } | null>(null);
	let failedTravel = $state<string | null>(null);

	const settle = <T,>(promise: Promise<T>, keep: (loaded: Loaded<T>) => void) =>
		promise.then(
			(value) => keep({ value, done: true }),
			() => keep({ value: null, done: true })
		);

	onMount(() => {
		void settle(files.darkness(), (loaded) => (darkness = loaded));
		void settle(files.horizon(), (loaded) => (horizon = loaded));
		void settle(loadClearNights(), (loaded) => (clearNights = loaded));
		void settle(askForecasts(), (loaded) => (forecasts = loaded));
	});

	const origin = $derived(region.origins.find(({ id }) => id === choices.origin) ?? null);

	// The travel file of the starting point's 10 km square, fetched when the starting point moves into another square.
	$effect(() => {
		const group = origin?.group;
		if (!group || untrack(() => travel?.group) === group) return;
		travel = { group, file: null };
		files.travel(group).then(
			(file) => {
				if (travel?.group === group) travel = { group, file };
			},
			() => {
				if (travel?.group === group) travel = { group, file: null };
				failedTravel = group;
			}
		);
	});
	const travelFile = $derived(travel?.file ?? null);

	// The choices live in the address after "#", so the back button and a saved link keep them. Browsers never send it.
	const hash = $derived(toHash(choices));
	$effect(() => {
		const next = `#${hash}`;
		untrack(() => {
			if (location.hash !== next) void goto(next, { replace: true, shallow: true, state: {} });
		});
	});

	const tonight = $derived(nightOf(now));
	const nights = $derived(nightsFor(choices, now));
	const events = $derived(nights ? eventsWithin(nights, region) : []);
	// An event outside the new dates can no longer be the goal.
	$effect(() => {
		const goal = choices.goal;
		if (!(PLAIN_GOALS as readonly string[]).includes(goal) && !events.some(({ id }) => id === goal)) untrack(() => (choices.goal = 'any'));
	});

	const published = $derived(destinations.filter(({ status, regionId }) => status === 'published' && regionId === region.id));
	const drafts = $derived(destinations.filter(({ status, regionId }) => status === 'draft' && regionId === region.id));
	const ready = $derived(travelFile !== null && darkness.done && horizon.done && clearNights.done && forecasts.done);
	const request = $derived(requestFor(choices, region, now));
	const planned = $derived.by(() => {
		if (!request || !ready || !origin) return null;
		const world = assembleWorld({
			region,
			destinations,
			originId: origin.id,
			travel: travelFile,
			darkness: darkness.value,
			horizon: horizon.value,
			forecasts: forecasts.value?.forecasts ?? {},
			clearNights: clearNights.value
		});
		return plan(request, world);
	});
	const recommendations = $derived(planned?.ok ? planned.recommendations : []);

	const steps = $derived(longestChoices(region).filter((minutes) => travelFile?.minutes.includes(minutes)));
	const shown = $derived(steps.filter((minutes) => minutes <= choices.longest));
	const empty: Zones = { type: 'FeatureCollection', features: [] };
	/** The lines are drawn within about 400 metres of the areas' outlines, smoothing what the map cannot show anyway. */
	const DRAWN_WITHIN = 0.004;
	const zones = $derived(
		travelFile && origin
			? reachAreas(travelFile, origin.id, choices.mode, shown.map((minutes) => ({ minutes, label: words.zoneLabel(minutes) })), DRAWN_WITHIN)
			: empty
	);
	const pins = $derived(
		pinsFor(recommendations.map(({ destinationId }) => destinations.find(({ id }) => id === destinationId)!).filter(Boolean))
	);
	const route = $derived(chosen && travelFile && origin ? routeOf(travelFile, origin.id, chosen, choices.mode) : null);
	const missingLine = $derived(forecasts.value ? words.missingWeather(forecasts.value.missing) : null);

	function chooseStart(regionId: string, originId: string) {
		rememberStart(regionId, originId);
		if (regionId !== region.id) onregion(regionId);
		else {
			choices.origin = originId;
			chosen = null;
		}
	}
	function chooseWhen(when: When) {
		if (when === 'dates' && !(choices.from && choices.to)) {
			choices.from = tonight;
			choices.to = addDays(tonight, 1);
		}
		choices.when = when;
	}
	async function showInList(ids: string[]) {
		chosen = ids[0]!;
		await tick();
		const item = document.getElementById(`plan-${chosen}`);
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		item?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
		item?.querySelector('a')?.focus({ preventScroll: true });
	}
	const summary = $derived.by(() => {
		if (!planned?.ok || !nights) return '';
		const count = recommendations.length;
		return `${count === 0 ? 'No suggestions' : count === 1 ? 'One suggestion' : `${count} suggestions`} for ${words.nightsLine(nights)}.`;
	});
</script>

<main class="split">
	<div class="panel">
		<h1>{origin ? `From ${origin.name}` : 'Plan a night out'}</h1>
		<p class="lead">Checked places near {region.name}, ranked for darkness, weather and the trip.</p>

		<form class="choices" aria-label="Your choices" onsubmit={(event) => event.preventDefault()}>
			<OriginPicker {region} {origin} onchoose={chooseStart} />

			<fieldset>
				<legend>When</legend>
				<div class="options">
					{#each Object.entries(words.whenWords) as [value, label] (value)}
						<label>
							<input type="radio" name="when" {value} checked={choices.when === value} onchange={() => chooseWhen(value as When)} />
							<span>{label}</span>
						</label>
					{/each}
				</div>
				{#if choices.when === 'dates'}
					<div class="dates">
						<label>
							<span>First night</span>
							<input type="date" bind:value={choices.from} min={tonight} max={addDays(tonight, FURTHEST_DAYS)} />
						</label>
						<label>
							<span>Last night</span>
							<input type="date" bind:value={choices.to} min={choices.from ?? tonight} max={addDays(choices.from ?? tonight, PLAN_RULES.request.longestNights - 1)} />
						</label>
					</div>
				{/if}
				<p class="quiet nights">
					{nights ? words.nightsLine(nights) : `Choose a first and last night, no more than ${PLAN_RULES.request.longestNights} nights in all.`}
				</p>
			</fieldset>

			<fieldset>
				<legend>Travelling by</legend>
				<div class="options">
					{#each region.modes as mode (mode)}
						<label><input type="radio" name="mode" value={mode} bind:group={choices.mode} /><span>{words.modeWords[mode]}</span></label>
					{/each}
				</div>
			</fieldset>

			<fieldset>
				<legend>Longest trip, on clear roads</legend>
				<div class="options">
					{#each longestChoices(region) as minutes (minutes)}
						<label>
							<input type="radio" name="longest" value={minutes} bind:group={choices.longest} />
							<span>{words.longestWords(minutes, PLAN_RULES.travel.stayFrom)}</span>
						</label>
					{/each}
				</div>
			</fieldset>

			<details class="more">
				<summary>More choices</summary>
				<label class="select">
					<span>What would you like to see?</span>
					<select bind:value={choices.goal}>
						{#each PLAIN_GOALS as goal (goal)}<option value={goal}>{words.goalWords[goal]}</option>{/each}
						{#each events as event (event.id)}<option value={event.id}>{words.eventGoal(event)}</option>{/each}
					</select>
				</label>
				<fieldset>
					<legend>Staying the night?</legend>
					<div class="options">
						{#each Object.entries(words.overnightWords) as [value, label] (value)}
							<label><input type="radio" name="stay" {value} bind:group={choices.overnight} /><span>{label}</span></label>
						{/each}
					</div>
				</fieldset>
				<fieldset>
					<legend>What matters most?</legend>
					<div class="options">
						{#each Object.entries(words.priorityWords) as [value, label] (value)}
							<label><input type="radio" name="matters" {value} bind:group={choices.priority} /><span>{label}</span></label>
						{/each}
					</div>
				</fieldset>
			</details>
		</form>

		<section class="results" aria-label="Suggestions">
			{#if !origin}
				<p class="hint">Choose where you start, and Cosmos will suggest places and nights.</p>
			{:else if !published.length}
				<h2>No checked places near {region.name} yet</h2>
				<p>We only suggest a place once someone has confirmed that you can be there at night, and a second person has read the proof.</p>
				<p class="quiet">The map already shows how far you can get from {origin.name} on clear roads.</p>
				<h3>If you already have a spot in mind</h3>
				<p>Call ahead, and ask:</p>
				<ul>
					<li>Can visitors be there after 9 pm, or only overnight guests?</li>
					<li>Is there an open area to look at the sky, and can lights near it be turned off?</li>
					<li>Is someone on site all night?</li>
					<li>What is the road like after dark, and is there phone signal?</li>
				</ul>
				<p>Your own terrace is a fine start too. <a href="/learn/without-a-telescope">See what you can spot without a telescope</a></p>
			{:else if failedTravel === origin.group && !travelFile}
				<p role="alert">The travel times for {origin.name} did not load. Check your connection, then choose the starting point again.</p>
			{:else if !nights}
				<p class="hint">Choose the nights you could go.</p>
			{:else if !planned}
				<p role="status">Working out the best nights…</p>
			{:else if !planned.ok}
				<div role="alert">
					<p>Cosmos could not plan this:</p>
					<ul>{#each planned.problems as problem (problem)}<li>{problem}</li>{/each}</ul>
				</div>
			{:else}
				<p class="summary" role="status">{summary}</p>
				{#if missingLine}<p class="note">{missingLine}</p>{/if}
				<PlanResults plan={planned} linkTo={(id) => placeLink(id, hash)} longest={choices.longest} {chosen} onchoose={(id) => (chosen = chosen === id ? null : id)} />
			{/if}
		</section>

		{#if drafts.length}
			<section>
				<h2>Drafts near {region.name}</h2>
				<DraftNote />
				<p class="quiet">Cosmos never suggests a draft, so these are not in the suggestions above.</p>
				<ul>{#each drafts as draft (draft.id)}<li><a href={placeLink(draft.id, hash)}>{draft.name}</a></li>{/each}</ul>
			</section>
		{/if}

		<section class="about">
			<h2>Reading the map</h2>
			{#if origin && shown.length}
				<p>
					Lines show how far you can get from {origin.name} {words.byMode[choices.mode]} on clear roads, in {words.zoneLegend(shown)}. The shorter the
					trip, the brighter the line. The ring marks the middle of {origin.name}.
				</p>
			{/if}
			{#if darkness.value}<GlowCaption dataYear={darkness.value.overlay.dataYear} />{/if}
			<h3>Where the information comes from</h3>
			<p class="quiet">
				Travel times are for clear roads, never a traffic prediction, worked out with <a href="https://valhalla.github.io/valhalla/">Valhalla</a> from
				<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> data, © OpenStreetMap contributors, under the
				<a href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License</a>. Traffic adds to them, so check live traffic before you leave.
			</p>
			<p class="quiet">
				Starting neighbourhoods are named places in OpenStreetMap, inside the city as the European Commission's
				<a href="https://doi.org/10.2905/A0DF7A6F-49DE-46EA-9BDE-563437A6E2BA">Global Human Settlement Layer</a> draws it for 2020, under
				<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
			</p>
			<p class="quiet">
				<a href="https://open-meteo.com/">Weather data by Open-Meteo.com</a>, under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Beyond 9 days,
				Cosmos uses how often nights are clear in that month, from <a href="https://power.larc.nasa.gov/">NASA POWER</a>, and says so.
			</p>
			{#if horizon.value}
				<p class="quiet">
					Hills around each place are {horizon.value.notice}. The organisations in charge of the Copernicus programme by law or by delegation do not incur
					any liability for any use of the Copernicus WorldDEM-30.
				</p>
			{/if}
		</section>
	</div>
	<div class="map">
		{#if darkness.value}
			<PlanMap
				regionId={region.id}
				bounds={region.mapBox!}
				darkness={darkness.value}
				overlayUrl={files.overlayUrl}
				{origin}
				{zones}
				{pins}
				{route}
				{chosen}
				onchoose={showInList}
			/>
		{:else}
			<p class="map-note">{darkness.done ? 'The map did not open. The list has every place.' : 'Opening the map…'}</p>
		{/if}
	</div>
</main>

<style>
	.lead {
		margin-top: 0.6rem;
		font-size: 1.1875rem;
	}
	h1 {
		font-size: clamp(2.6rem, 2rem + 2.6vw, 4.25rem);
		overflow-wrap: anywhere;
	}
	/* On a phone the map stays put at the top and the panel slides up over it. The choices come first in the page,
	   so a keyboard or screen reader reaches them before the map. */
	.split {
		display: flex;
		flex-direction: column;
	}
	.map {
		order: -1;
		position: sticky;
		top: 0;
		height: 42svh;
		min-height: 14rem;
		margin-top: 0.5rem;
		--credit-up: 1.1rem;
	}
	.map-note {
		display: grid;
		place-items: center;
		height: 100%;
		background: #0e0f10;
		color: var(--quiet);
	}
	.panel {
		position: relative;
		margin-top: -1rem;
		padding: 1.5rem 1.25rem 3rem;
		border-top: 1px solid var(--line);
		background: var(--ground);
	}
	.choices {
		display: grid;
		gap: 1.25rem;
		margin-top: 1.5rem;
	}
	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend,
	.select > span,
	.dates span {
		padding: 0;
		color: var(--quiet);
	}
	.options {
		display: flex;
		flex-wrap: wrap;
		column-gap: 1.25rem;
	}
	.options label {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-height: 2.75rem;
		cursor: pointer;
	}
	input[type='radio'] {
		width: 1.15rem;
		height: 1.15rem;
		margin: 0;
		accent-color: var(--accent);
	}
	.dates {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 1.25rem;
		margin: 0.25rem 0 0.5rem;
	}
	.dates label,
	.select {
		display: grid;
		gap: 0.25rem;
	}
	input[type='date'],
	select {
		min-height: 2.75rem;
		padding: 0 0.6rem;
		border: 1px solid var(--line);
		background: var(--raised);
		color: var(--text);
		font: inherit;
	}
	.select {
		min-width: 0;
	}
	select {
		width: 100%;
		min-width: 0;
	}
	.nights {
		margin-top: 0.15rem;
		font-size: 0.9375rem;
	}
	.more {
		border-top: 1px solid var(--line);
	}
	.more > summary {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		color: var(--accent-ink);
		font-weight: 500;
		cursor: pointer;
	}
	.more[open] {
		display: grid;
		gap: 1.25rem;
		padding-bottom: 0.5rem;
	}
	.results {
		margin-top: 2rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--line);
	}
	.results h2 {
		font-size: 2rem;
		margin-bottom: 0.6rem;
	}
	.results h3 {
		margin: 1.5rem 0 0.4rem;
	}
	.results ul,
	section > ul {
		margin: 0.5rem 0 1rem;
		padding-left: 1.25rem;
	}
	.results p + p {
		margin-top: 0.5rem;
	}
	.summary {
		font-weight: 500;
	}
	.note {
		margin-top: 0.5rem;
		padding: 0.6rem 0.9rem;
		border-left: 3px solid var(--warn);
	}
	.hint {
		color: var(--quiet);
	}
	section {
		margin-top: 2.5rem;
	}
	.about h2 {
		margin-bottom: 0.7rem;
		font-size: 2rem;
	}
	.about h3 {
		margin: 1.5rem 0 0.25rem;
	}
	.about p + p {
		margin-top: 0.75rem;
	}
	@media (min-width: 60rem) {
		.split {
			display: grid;
			grid-template-columns: minmax(24rem, 34rem) 1fr;
			margin-top: 0.75rem;
		}
		.map {
			order: 0;
			height: 100svh;
			margin: 0;
			--credit-up: 0;
		}
		.panel {
			margin: 0;
			padding: 1.5rem 2rem 3rem;
			border: 0;
		}
	}
</style>
