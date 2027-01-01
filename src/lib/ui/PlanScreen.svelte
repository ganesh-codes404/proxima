<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { isApp } from '#lib/app.ts';
	import { loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import type { Destination, GeoPoint, Region } from '#lib/core/contracts.ts';
	import { addDays, nightOf } from '#lib/core/night.ts';
	import type { RegionDarkness } from '#lib/map/darkness.ts';
	import { darknessAtPoint, type DarknessGrid } from '#lib/map/grid.ts';
	import {
		defaults,
		eventsWithin,
		FURTHEST_DAYS,
		fromHash,
		longestChoices,
		nightsFor,
		PLAIN_GOALS,
		readSpot,
		rememberedSpot,
		rememberedStart,
		rememberSpot,
		rememberStart,
		requestFor,
		toHash,
		type Choices,
		type When
	} from '#lib/plan/choices.ts';
	import { openInputs, SPOT_ID } from '#lib/plan/open.ts';
	import { spotForecast } from '#lib/plan/sources.ts';
	import { onAppleDevice } from '#lib/plan/traffic.ts';
	import * as words from '#lib/plan/words.ts';
	import { assembleWorld } from '#lib/plan/world.ts';
	import { plan, planOpen } from '#lib/planner/plan.ts';
	import type { Forecast } from '#lib/planner/types.ts';
	import { PLAN_RULES } from '#lib/planner/rules.ts';
	import { phrases } from '#lib/planner/words.ts';
	import { pinsFor } from '#lib/places/near.ts';
	import type { RegionAreas } from '#lib/regions/areas.ts';
	import type { RegionFiles } from '#lib/regions/files.ts';
	import type { RegionHorizon } from '#lib/regions/horizon.ts';
	import { reachAreas, routeOf, type TravelFile, type Zones } from '#lib/regions/travel.ts';
	import type { Forecasts } from '#lib/weather/destinations.ts';
	import DraftNote from './DraftNote.svelte';
	import GlowCaption from './GlowCaption.svelte';
	import BigAnswer from './BigAnswer.svelte';
	import OpenCard from './OpenCard.svelte';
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
		/** The forecast for the person's own spot. */
		forecastAt?: (at: GeoPoint) => Promise<Forecast | null>;
	};
	let {
		region,
		destinations,
		files,
		forecasts: askForecasts,
		now,
		onregion,
		placeLink = (id, hash) => `/discover/${id}#${hash}`,
		forecastAt = spotForecast
	}: Props = $props();

	// Read once: this screen is only ever drawn in the browser, after the clock has started.
	const start = untrack(() => {
		const chosen = { ...defaults(region), ...fromHash(location.hash, region) };
		return { ...chosen, origin: chosen.origin ?? rememberedStart(region), spot: chosen.spot ?? rememberedSpot(region) };
	});
	let choices = $state<Choices>(start);
	let chosen = $state<string | null>(null);

	type Loaded<T> = { value: T | null; done: boolean };
	const nothing = { value: null, done: false };
	let darkness = $state.raw<Loaded<RegionDarkness>>(nothing);
	let horizon = $state.raw<Loaded<RegionHorizon>>(nothing);
	let clearNights = $state.raw<Loaded<ClearNights>>(nothing);
	let forecasts = $state.raw<Loaded<Forecasts>>(nothing);
	let areasFile = $state.raw<Loaded<RegionAreas | null>>(nothing);
	let grid = $state.raw<Loaded<DarknessGrid | null>>(nothing);
	let spotWeather = $state.raw<{ key: string; forecast: Forecast | null; done: boolean } | null>(null);
	let picking = $state(false);
	let spotText = $state('');
	let spotProblem = $state<string | null>(null);
	let onApple = $state(false);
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
		void settle(files.areas(), (loaded) => (areasFile = loaded));
		onApple = isApp || onAppleDevice(navigator.userAgent);
	});

	// The person's own spot: kept on this device, with the forecast for its 10 km square.
	$effect(() => {
		const spot = choices.spot;
		untrack(() => rememberSpot(region.id, spot));
		if (!spot) return;
		const key = `${spot.lat},${spot.lon}`;
		if (untrack(() => spotWeather?.key) === key) return;
		spotWeather = { key, forecast: null, done: false };
		forecastAt(spot).then(
			(forecast) => {
				if (spotWeather?.key === key) spotWeather = { key, forecast, done: true };
			},
			() => {
				if (spotWeather?.key === key) spotWeather = { key, forecast: null, done: true };
			}
		);
	});
	// The sky glow for a spot, from the darkness grid: fetched once, only when there is a spot. It needs darkness.json's layout.
	$effect(() => {
		if (!choices.spot || !darkness.value || untrack(() => grid) !== nothing) return;
		const layout = darkness.value;
		grid = { value: null, done: false };
		void settle(files.grid(layout), (loaded) => (grid = loaded));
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

	// The darkest areas within the longest trip, and the person's own spot, planned whatever checked places there are.
	const spotDarkness = $derived(choices.spot && grid.value ? darknessAtPoint(grid.value, choices.spot) : null);
	const open = $derived.by(() => {
		if (!request || !ready || !areasFile.done || !origin) return null;
		const world = assembleWorld({
			region,
			destinations: [],
			originId: origin.id,
			travel: travelFile,
			darkness: darkness.value,
			horizon: null,
			forecasts: forecasts.value?.forecasts ?? {},
			clearNights: clearNights.value
		});
		const spot = choices.spot ? { at: choices.spot, darkness: spotDarkness, forecast: spotWeather?.forecast ?? null } : null;
		const inputs = openInputs({ world, originId: origin.id, mode: choices.mode, longest: choices.longest, travel: travelFile, areas: areasFile.value, spot });
		return { ...inputs, plan: planOpen(request, inputs.world, inputs.sites) };
	});
	const areaSites = $derived(open ? open.sites.filter(({ kind }) => kind === 'area') : []);
	const letters = $derived(new Map(areaSites.map(({ id }, i) => [id, String.fromCharCode(65 + i)])));
	const openItem = (id: string) => (open?.plan.ok ? (open.plan.recommendations.find(({ destinationId }) => destinationId === id) ?? null) : null);
	const openReasons = (id: string) => (open?.plan.ok ? open.plan.whyNot.filter(({ destinationId }) => destinationId === id) : []);
	const mapAreas = $derived(
		areaSites.map(({ id, name, at }) => ({ id, name, at, label: letters.get(id)!, box: areasFile.value!.areas[id]!.box }))
	);
	/** The answer at the top: a checked place's best night if there is one, otherwise the darkest area within the trip. */
	const hero = $derived.by(() => {
		if (!origin) return null;
		if (published.length && recommendations[0]) return { item: recommendations[0], label: null, area: false };
		for (const site of [...areaSites].reverse()) {
			const item = openItem(site.id);
			if (item) return { item, label: letters.get(site.id) ?? null, area: true };
		}
		return null;
	});
	const heroLeave = $derived(hero?.item.itinerary.find(({ kind }) => kind === 'leave')?.text ?? null);
	const heroTravel = $derived(hero?.item.factors.find(({ name }) => name === 'travel')?.sentence ?? '');
	/** Every choice in one line, for the folded trip: "From 2nd Block. The next 7 nights, by car, up to 3 hours." */
	const tripLine = $derived(
		origin
			? `From ${origin.name}. ${choices.when === 'dates' && nights ? words.nightsLine(nights) : words.whenWords[choices.when]}, ${words.byMode[choices.mode]}, ${words.longestWords(choices.longest, PLAN_RULES.travel.stayFrom).toLowerCase()}.`
			: ''
	);
	const working = $derived(!!origin && !!nights && (!planned || !open));
	const spotWaiting = $derived(!!choices.spot && (!spotWeather?.done || (!grid.done && !grid.value)));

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
	const route = $derived(chosen && chosen !== SPOT_ID && travelFile && origin ? routeOf(travelFile, origin.id, chosen, choices.mode) : null);
	const missingFor = (ids: string[]) =>
		forecasts.value ? words.missingWeather(Object.fromEntries(Object.entries(forecasts.value.missing).filter(([id]) => ids.includes(id)))) : null;
	const missingLine = $derived(missingFor(published.map(({ id }) => id)));
	const missingAreas = $derived(missingFor(areaSites.map(({ id }) => id)));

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
	function placeSpot(at: GeoPoint | null) {
		picking = false;
		spotProblem = null;
		choices.spot = at;
		if (at) void showInList([SPOT_ID]);
		else if (chosen === SPOT_ID) chosen = null;
	}
	function pickOnMap(at: GeoPoint) {
		const spot = readSpot(`${at.lat},${at.lon}`, region);
		if (spot) placeSpot(spot);
		else spotProblem = words.spotOutside(region.name);
	}
	function typeSpot(event: SubmitEvent) {
		event.preventDefault();
		const spot = readSpot(spotText, region);
		if (spot) {
			spotText = '';
			placeSpot(spot);
		} else spotProblem = spotText.trim() ? words.spotUnreadable(region.name) : words.spotMissing;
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

<main class={["split", { started: !!origin }]}>
	<div class="panel">
		{#if hero}
			<BigAnswer ask="Where should I go?" answer="{words.nightWord(hero.item.night, tonight)}." tone="yes">
				<p class="for">{hero.area ? words.darkestWithin(choices.longest, PLAN_RULES.travel.stayFrom, hero.item.name) : `${hero.item.name}.`}</p>
				<p class={['trust', { checked: !hero.area }]}>{hero.area ? phrases.areaUnchecked : 'Checked by Cosmos'}</p>
				<p class="quiet">{heroTravel}{heroLeave ? ` ${heroLeave}.` : ''}</p>
				<button type="button" class="btn" onclick={() => showInList([hero.item.destinationId])}>See the plan</button>
			</BigAnswer>
		{:else if working}
			<BigAnswer ask="Where should I go?" answer="Looking…"><p role="status">Working out the best nights from {origin?.name}…</p></BigAnswer>
		{:else if origin && nights && open?.plan.ok}
			<BigAnswer ask="Where should I go?" answer="No night." tone="no"><p>{words.NO_NIGHT}</p></BigAnswer>
		{:else}
			<BigAnswer ask="Where should I go?" answer="Out of town."><p>{words.OUT_OF_TOWN}</p></BigAnswer>
		{/if}

		{#if !origin}
			<form class="choices" aria-label="Where you start" onsubmit={(event) => event.preventDefault()}>
				<OriginPicker {region} {origin} onchoose={chooseStart} />
			</form>
		{:else}
			<!-- Once there is a start, the choices fold into one line that says them all; a tap opens them. -->
			<details class="fold trip">
				<summary><span>Your trip<small>{tripLine}</small></span></summary>
				<form class="choices inside" aria-label="Your choices" onsubmit={(event) => event.preventDefault()}>
					<OriginPicker {region} {origin} onchoose={chooseStart} />
					<fieldset>
						<legend>When can you go?</legend>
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
						<legend>How will you travel?</legend>
						<div class="options">
							{#each region.modes as mode (mode)}
								<label><input type="radio" name="mode" value={mode} bind:group={choices.mode} /><span>{words.modeWords[mode]}</span></label>
							{/each}
						</div>
					</fieldset>

					<fieldset>
						<legend>How far will you go?</legend>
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
						<summary>More options</summary>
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
			</details>
		{/if}

		{#if origin}
		<section class="results" aria-label="Suggestions">
			{#if failedTravel === origin.group && !travelFile}
				<p role="alert">The travel times for {origin.name} did not load. Check your connection, then choose the starting point again.</p>
			{:else if !nights}
				<p class="hint">Choose the nights you could go.</p>
			{:else if !planned || !open}
				<p role="status">Working out the best nights…</p>
			{:else if !planned.ok}
				<div role="alert">
					<p>Cosmos could not plan this:</p>
					<ul>{#each planned.problems as problem (problem)}<li>{problem}</li>{/each}</ul>
				</div>
			{:else}
				{#if published.length}
					<p class="summary" role="status">{summary}</p>
					{#if missingLine}<p class="note">{missingLine}</p>{/if}
					<PlanResults plan={planned} linkTo={(id) => placeLink(id, hash)} longest={choices.longest} {chosen} onchoose={(id) => (chosen = chosen === id ? null : id)} />
				{/if}

				<section class="areas" aria-labelledby="areas-heading">
					<h2 id="areas-heading">Dark skies you can reach</h2>
					<p class="quiet">
						{#if !published.length}<strong>No checked places near {region.name} yet.</strong>{/if}
						Nobody has checked a spot in these areas, so stop only where you are allowed to be at night, such as a stay you have booked.
						{#if choices.longest > PLAN_RULES.travel.stayFrom}They stay within 3 hours, because a longer trip needs a confirmed place to stay.{/if}
					</p>
					{#if missingAreas}<p class="note">{missingAreas}</p>{/if}
					{#if areaSites.length}
						<ol class="cards">
							{#each areaSites as site (site.id)}
								<OpenCard
									id={site.id}
									kind="area"
									cautions={site.cautions}
									name={site.name}
									label={letters.get(site.id) ?? null}
									item={openItem(site.id)}
									reasons={openReasons(site.id)}
									chosen={chosen === site.id}
									onchoose={(id) => (chosen = chosen === id ? null : id)}
									mode={choices.mode}
									{onApple}
								/>
							{/each}
						</ol>
					{:else}
						<p class="empty">{areasFile.value ? `No dark area is worked out for ${origin.name} yet.` : 'The dark areas did not load.'}</p>
					{/if}
					<details class="fold call-ahead">
						<summary>Before you stop somewhere, call ahead and ask</summary>
						<ul class="inside">
							<li>Can visitors be there after 9 pm, or only overnight guests?</li>
							<li>Is there an open area to look at the sky, and can lights near it be turned off?</li>
							<li>Is someone on site all night?</li>
							<li>What is the road like after dark, and is there phone signal?</li>
						</ul>
					</details>
				</section>
			{/if}
		</section>
		{/if}

		{#if drafts.length}
			<section>
				<h2>Drafts near {region.name}</h2>
				<DraftNote />
				<p class="quiet">Cosmos never suggests a draft, so these are not in the suggestions above.</p>
				<ul>{#each drafts as draft (draft.id)}<li><a href={placeLink(draft.id, hash)}>{draft.name}</a></li>{/each}</ul>
			</section>
		{/if}

		<div class="folds">
			{#if origin}
				<details class="fold own" open={!!choices.spot}>
					<summary>Plan your own spot</summary>
					<div class="inside">
						<p>Plan for somewhere you already know you can be at night, such as a farm or a stay you have booked. Cosmos has not checked it.</p>
						{#if choices.spot}
							{#if !open || !nights}
								<p class="quiet">Choose the nights you could go, and Cosmos will plan your spot.</p>
							{:else if spotWaiting}
								<p role="status">Working out your spot…</p>
							{:else if !open.spotTrip}
								<p class="note">Your spot is more than 3 hours from {origin.name} {words.byMode[choices.mode]}, or no road reaches it, so Cosmos cannot plan the trip.</p>
							{:else}
								<ol class="cards">
									<OpenCard
										id={SPOT_ID}
										kind="spot"
										cautions={[]}
										name="Your spot"
										label={null}
										item={openItem(SPOT_ID)}
										reasons={openReasons(SPOT_ID)}
										chosen={chosen === SPOT_ID}
										onchoose={(id) => (chosen = chosen === id ? null : id)}
										mode={choices.mode}
										{onApple}
									/>
								</ol>
							{/if}
							<p class="spot-actions">
								<button type="button" class="text-button" aria-pressed={picking} onclick={() => (picking = !picking)}>
									{picking ? 'Tap the map where your spot is' : 'Move it on the map'}
								</button>
								<button type="button" class="text-button" onclick={() => placeSpot(null)}>Forget this spot</button>
							</p>
						{:else}
							<p class="spot-actions">
								<button type="button" class="btn" aria-pressed={picking} onclick={() => (picking = !picking)}>
									{picking ? 'Now tap the map where your spot is' : 'Choose it on the map'}
								</button>
							</p>
						{/if}
						{#if picking}<p class="quiet" role="status">Tap the map where your spot is, or choose the button again to stop.</p>{/if}
						<details class="type-spot" open={!!spotProblem}>
						<summary>Or type its position</summary>
						<form class="spot-form" onsubmit={typeSpot}>
							<label>
								<span>As a maps app copies it</span>
								<input type="text" inputmode="decimal" autocomplete="off" placeholder="17.385, 78.487" bind:value={spotText} aria-describedby={spotProblem ? 'spot-problem' : undefined} />
							</label>
							<button type="submit" class="text-button">Use this position</button>
						</form>
						{#if spotProblem}<p id="spot-problem" class="note" role="alert">{spotProblem}</p>{/if}
						<p class="quiet small">
							To get its weather, Cosmos asks for the forecast of the 10 km square around it, as Tonight does for your location. Its travel time comes
							from the lines on the map, so it is only as close as 15 minutes.
						</p>
						</details>
						<p class="quiet small">Your spot stays on this device.</p>
					</div>
				</details>
			{/if}

			<details class="fold about">
				<summary>Reading the map</summary>
				<div class="inside">
					{#if origin && shown.length}
						<p>
							Lines show how far you can get from {origin.name} {words.byMode[choices.mode]} on clear roads, in {words.zoneLegend(shown)}. The shorter the
							trip, the brighter the line. The ring marks the middle of {origin.name}.
						</p>
					{/if}
					{#if darkness.value}<GlowCaption dataYear={darkness.value.overlay.dataYear} />{/if}
				</div>
			</details>
			<details class="fold sources">
				<summary>Where the information comes from</summary>
				<div class="inside">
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
				</div>
			</details>
		</div>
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
				areas={mapAreas}
				spot={choices.spot}
				{picking}
				onpick={pickOnMap}
			/>
		{:else}
			<p class="map-note">{darkness.done ? 'The map did not open. The list has every place.' : 'Opening the map…'}</p>
		{/if}
	</div>
</main>

<style>
	.panel :global(.for) {
		font-size: var(--type-title-3);
		line-height: 1.35;
	}
	.panel :global(.answer-block .trust) {
		margin: 0.6rem 0 0.5rem;
	}
	.panel :global(.answer-block .btn) {
		margin-top: 0.9rem;
	}
	/* On a phone the map stays put at the top and the panel slides up over it. The choices come first in the page,
	   so a keyboard or screen reader reaches them before the map. */
	.split {
		display: flex;
		flex-direction: column;
		padding-top: calc(4.25rem + env(safe-area-inset-top)); /* clear of the header */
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
		background: var(--ground);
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
	/* The trip's choices, folded to one line once there is a start. */
	.trip {
		margin-top: var(--space-5);
	}
	.trip .choices {
		margin-top: 0;
	}
	.folds {
		margin-top: 2.5rem;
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
	legend,
	.select > span {
		margin-bottom: 0.5rem;
		color: var(--text);
		font-weight: 600;
	}
	/* Each choice is a pill to tap. The radio stays, unseen, for keyboards and screen readers. */
	.options {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.options label {
		position: relative;
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		padding: 0 1rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-s);
		color: var(--quiet);
		cursor: pointer;
		transition: background-color 0.2s var(--ease), color 0.2s var(--ease);
	}
	.options input[type='radio'] {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.options label:has(:checked) {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 500;
	}
	.options label:has(:focus-visible) {
		outline: 2px solid var(--accent-ink);
		outline-offset: 2px;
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
		border-radius: var(--radius-s);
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
		font-size: var(--type-subhead);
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
		font-size: var(--type-large-title);
		margin-bottom: 0.6rem;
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
	.areas {
		margin-top: 2.25rem;
	}
	.cards {
		margin: 0.5rem 0 0;
		padding: 0;
		list-style: none;
	}
	.empty {
		margin-top: 0.75rem;
		padding: 0.9rem 0;
		border-top: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
		color: var(--quiet);
	}
	.call-ahead {
		margin-top: 1rem;
	}
	.type-spot {
		margin-top: 0.75rem;
		border-top: 1px solid var(--line);
	}
	.type-spot > summary {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		color: var(--accent-ink);
		font-weight: 500;
		cursor: pointer;
	}
	.spot-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.5rem;
		margin-top: 0.75rem;
	}
	.spot-form {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 0.5rem 1rem;
		margin-top: 1rem;
	}
	.spot-form label {
		display: grid;
		gap: 0.25rem;
		min-width: 0;
	}
	.spot-form label > span {
		color: var(--quiet);
	}
	.spot-form input {
		min-height: 2.75rem;
		width: min(100%, 16rem);
		padding: 0 0.6rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-s);
		background: var(--raised);
		color: var(--text);
		font: inherit;
	}
	.small {
		margin-top: 0.75rem;
		font-size: var(--type-subhead);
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
	.sources p {
		margin-bottom: 0.75rem;
	}
	@media (max-width: 59.99rem) {
		.split:not(.started) .map {
			display: none;
		}
		.split:not(.started) .panel {
			margin-top: 0;
			border-top: 0;
		}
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
