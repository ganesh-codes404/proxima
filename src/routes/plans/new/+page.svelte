<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { isApp } from '#lib/app.ts';
	import { loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import { yearAhead } from '#lib/coming-up/calendar.ts';
	import { eventName } from '#lib/coming-up/words.ts';
	import { addDays } from '#lib/core/night.ts';
	import { keep, savePlan } from '#lib/keep/store.svelte.ts';
	import { kmFrom, loadPhotos, placeHref, placeLine, spotHref, type Photos } from '#lib/places/catalogue.ts';
	import { loadNightInputs, type NightInputs } from '#lib/places/night.ts';
	import { dateFromHash, placeFromHash, type Named } from '#lib/places/resolve.ts';
	import { onAppleDevice, trafficLinks } from '#lib/plan/traffic.ts';
	import { arriveBy, stepsFor } from '#lib/plans/itinerary.ts';
	import { tonight } from '#lib/sky/engine.ts';
	import { FORECAST_DAYS, momentsWithin, nightReport, stayWindow } from '#lib/spot/report.ts';
	import { cautionText } from '#lib/spot/where.ts';
	import { clock, fullDate, weekday } from '#lib/tonight/words.ts';
	import { roundPoint } from '#lib/core/location.ts';
	import { bestWindow, chanceFor } from '#lib/tonight/chances.ts';
	import ClearChance from '#lib/ui/ClearChance.svelte';
	import NightTimeline from '#lib/ui/NightTimeline.svelte';
	import { createOutlookProvider, type NightOdds } from '#lib/weather/client.ts';
	import { createPhoneOutlookProvider } from '#lib/weather/on-phone.ts';
	import { place as here } from '#lib/ui/place.svelte.ts';
	import PlaceSearch from '#lib/ui/PlaceSearch.svelte';

	// Plan a night out, in the order people think about it: where, which night, will the sky be good, when to look,
	// how to get there, then the plan itself, saved on this device. Each step fills in as the one before is chosen.

	let named = $state.raw<Named | null>(null);
	let ready = $state(false);
	let date = $state('');
	let eventId = $state<string | null>(null);
	let inputs = $state.raw<NightInputs | null>(null);
	let failed = $state('');
	let clearNights = $state.raw<ClearNights | null>(null);
	let photos = $state.raw<Photos | null>(null);
	let onApple = $state(false);
	let outlook = $state.raw<NightOdds[] | null>(null);
	const outlookProvider = isApp ? createPhoneOutlookProvider() : createOutlookProvider();

	async function read(hash: string) {
		ready = false;
		inputs = null;
		failed = '';
		named = await placeFromHash(hash).catch(() => null);
		date = dateFromHash(hash) ?? '';
		eventId = new URLSearchParams(hash.slice(1)).get('event');
		ready = true;
		if (!named) return;
		outlook = null;
		const asked = named;
		void outlookProvider.outlook(roundPoint(named.spot.at)).then((answer) => asked === named && answer.ok && (outlook = answer.nights), () => {});
		if (named.id) void loadPhotos().then((all) => (photos = all[named!.id!] ?? null), () => {});
		try {
			inputs = await loadNightInputs(named.spot);
		} catch {
			failed = 'This place’s maps did not load. Check your connection and try again.';
		}
	}
	onMount(() => {
		onApple = isApp || onAppleDevice(navigator.userAgent);
		void loadClearNights().then((found) => (clearNights = found), () => {});
	});
	afterNavigate(() => void read(location.hash));

	const spot = $derived(named?.spot ?? null);
	const now = $derived(here.now ?? new Date());
	const today = $derived(spot ? tonight(spot.at, now).date : '');
	const chosenDate = $derived(date || today);
	const report = $derived(
		spot && inputs
			? nightReport({ at: spot.at, date: chosenDate, now, darkness: inputs.world.darkness, horizon: inputs.world.horizon, forecast: inputs.weather, clearNights, aboveGround: inputs.world.aboveGround })
			: null
	);
	const window = $derived(report ? stayWindow(report, { fromSunset: false, untilSunrise: false }) : null);
	const moments = $derived(report ? momentsWithin(report, { fromSunset: false, untilSunrise: false }) : []);
	const steps = $derived(report && spot ? stepsFor(report, spot.name) : []);
	const chance = $derived.by(() => {
		if (!spot || !today) return null;
		const ask = (window: 'evening' | 'beforeDawn') => chanceFor({ hours: inputs?.weather?.hours ?? [], outlook, file: clearNights, at: spot.at, date: chosenDate, today, window });
		return bestWindow(ask('evening'), ask('beforeDawn'));
	});
	const arrive = $derived(report ? arriveBy(report) : null);
	const km = $derived(spot ? kmFrom({ at: spot.at }, here.city.at) : null);
	const links = $derived(spot ? trafficLinks(spot.at, 'car', onApple) : null);
	const event = $derived(eventId && clearNights !== undefined ? (yearAhead(here.city.at, new Date(), clearNights).find((e) => e.id === eventId) ?? null) : null);
	const line = $derived(named?.place ? placeLine(named.place) : spot ? [spot.district, spot.state].filter(Boolean).join(', ') : '');
	const cautions = $derived([
		'Nobody has checked this place: confirm it is open, safe and allowed at night before you go.',
		...(named?.place?.cautions ?? []).map((c) => `${c}.`),
		...(inputs?.world.cautions ?? []).map(cautionText)
	]);
	const nights = $derived(today ? Array.from({ length: 7 }, (_, i) => addDays(today, i)) : []);

	function save() {
		if (!named || !spot || !report) return;
		const made = savePlan({
			date: chosenDate,
			place: { id: named.id, name: spot.name, line, href: named.id ? placeHref(named.id) : spotHref(spot), photo: photos?.card ?? null, at: spot.at },
			event: event ? { id: event.id, name: eventName(event.event) } : null,
			verdict: report.verdict,
			best: report.best ? { from: report.best.from.toISOString(), until: report.best.until.toISOString() } : null,
			steps,
			cautions
		});
		void goto(`/plans/view#id=${made.id}`);
	}
	const kmWords = (value: number) => (value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString('en-IN'));
	const pickRecent = $derived(keep.kept.filter((k) => k.kind === 'place').slice(0, 4));
</script>

<svelte:head><title>Plan a night out | Cosmos</title></svelte:head>

<main class="page narrow">
	<header class="intro">
		<p class="back"><a href="/plans">Plans</a></p>
		<h1>Plan a night out</h1>
		{#if event}<p class="lede">For the {eventName(event.event)}.</p>{/if}
	</header>

	<ol class="steps">
		<li class={['step', { done: !!spot }]}>
			<span class="n" aria-hidden="true">1</span>
			<div class="body">
				<h2>Where</h2>
				{#if !ready}
					<div class="loading-block" style:height="3.5rem" aria-hidden="true"></div>
				{:else if spot}
					<div class="chosen">
						{#if photos}<img src={photos.card} alt="" />{/if}
						<div>
							<p class="name serif">{spot.name}</p>
							{#if line}<p class="quiet small">{line}</p>{/if}
							<a class="change" href="/plans/new">Choose another place</a>
						</div>
					</div>
				{:else}
					<p class="quiet">Choose a place: one of the dark places Cosmos found, or any hill, village or coordinates.</p>
					<PlaceSearch id="plan-where" label="Search for a place" base="/plans/new" />
					{#if pickRecent.length}
						<p class="quiet small">Or one you saved:</p>
						<div class="picks">
							{#each pickRecent as kept (kept.id)}
								<a class="chip" href={`/plans/new#${kept.href.split('#')[1] ?? ''}`}>{kept.name}</a>
							{/each}
						</div>
					{/if}
				{/if}
			</div>
		</li>

		{#if spot}
			<li class="step done">
				<span class="n" aria-hidden="true">2</span>
				<div class="body">
					<h2>Which night</h2>
					<div class="nights" role="group" aria-label="Which night">
						{#each nights as d (d)}
							<button type="button" class="chip" aria-pressed={chosenDate === d} onclick={() => (date = d)}>{d === today ? 'Tonight' : d === addDays(today, 1) ? 'Tomorrow' : weekday(d, 'short') + ' ' + Number(d.slice(8))}</button>
						{/each}
						<label class="chip pick">
							<span>{nights.includes(chosenDate) ? 'Later' : fullDate(chosenDate)}</span>
							<input type="date" min={today} max={addDays(today, 365)} value={chosenDate} onchange={(e) => (date = e.currentTarget.value || today)} />
						</label>
					</div>
				</div>
			</li>

			<li class={['step', { done: !!report }]}>
				<span class="n" aria-hidden="true">3</span>
				<div class="body">
					<h2>Will the sky be good?</h2>
					{#if failed}
						<p role="alert">{failed}</p>
					{:else if !report}
						<div class="loading-block" style:height="4rem" aria-hidden="true"></div>
						<p class="unseen" role="status">Working out the night…</p>
					{:else}
						<p class="answer tone-{report.verdict.tone}">{report.verdict.answer}</p>
						<p>{report.verdict.line}</p>
						{#if chance}<ClearChance {chance} />{/if}
						{#if report.forecastFrom}<p class="quiet small">Beyond the {FORECAST_DAYS}-day forecast, so this uses the usual weather. Look again from {fullDate(report.forecastFrom)}.</p>{/if}
						{#if inputs?.note && !report.forecastFrom}<p class="quiet small">{inputs.note}</p>{/if}
					{/if}
				</div>
			</li>

			{#if report}
				<li class="step done">
					<span class="n" aria-hidden="true">4</span>
					<div class="body">
						<h2>When to look up</h2>
						{#if report.best}
							<p class="big tabular-line">{clock(report.best.from)} to {clock(report.best.until)}</p>
							{#if report.best.why.length}<p class="quiet">{report.best.why.join(' ')}</p>{/if}
						{:else}
							<p>No long dark, clear stretch this night{report.noWindow === 'moon' ? ': the Moon is up for most of it' : report.noWindow === 'cloud' ? ': cloud is likely' : ''}. You can still save the plan, or choose another night.</p>
						{/if}
						{#if window}<NightTimeline {report} {window} {moments} />{/if}
					</div>
				</li>

				<li class="step done">
					<span class="n" aria-hidden="true">5</span>
					<div class="body">
						<h2>Getting there</h2>
						<p>{#if km !== null}About {kmWords(km)} km from {here.city.name} in a straight line.{' '}{/if}{#if arrive}Aim to arrive by <strong>{clock(arrive)}</strong>.{/if}</p>
						{#if links}
							<p class="links">
								<a class="btn quiet-btn" href={links.google} target="_blank" rel="noreferrer">Drive time in Google Maps</a>
								{#if links.apple}<a class="btn quiet-btn" href={links.apple} target="_blank" rel="noreferrer">Apple Maps</a>{/if}
							</p>
						{/if}
					</div>
				</li>

				<li class="step done">
					<span class="n" aria-hidden="true">6</span>
					<div class="body">
						<h2>Your plan</h2>
						{#if steps.length}
							<ol class="itinerary">
								{#each steps as s, i (i)}
									<li><span class="time tabular">{s.time ?? ''}</span><div><strong>{s.title}</strong><p class="quiet">{s.text}</p></div></li>
								{/each}
							</ol>
						{/if}
						<ul class="cautions">{#each cautions as c (c)}<li>{c}</li>{/each}</ul>
					</div>
				</li>

				<li class="step">
					<span class="n" aria-hidden="true">7</span>
					<div class="body">
						<h2>Save it</h2>
						<p class="quiet">Plans stay on this device. Nothing is sent anywhere.</p>
						<p><button type="button" class="btn" onclick={save}>Save plan</button></p>
					</div>
				</li>
			{/if}
		{/if}
	</ol>
</main>

<style>
	main {
		display: grid;
		gap: var(--space-6);
		padding-top: calc(5.5rem + env(safe-area-inset-top));
	}
	.intro {
		display: grid;
		gap: var(--space-2);
	}
	.back a {
		font-weight: 500;
		text-decoration: none;
	}
	.back a::before {
		content: '‹ ';
	}
	.lede {
		color: var(--quiet);
		font-size: var(--type-title-3);
	}
	.steps {
		display: grid;
		padding: 0;
		list-style: none;
	}
	.step {
		position: relative;
		display: grid;
		grid-template-columns: 2.25rem 1fr;
		gap: var(--space-4);
		padding-bottom: var(--space-6);
	}
	/* The steps are joined by a line, so the plan reads as one path. */
	.step:not(:last-child)::before {
		content: '';
		position: absolute;
		top: 2.5rem;
		bottom: 0.25rem;
		left: calc(1.125rem - 0.5px);
		width: 1px;
		background: var(--line);
	}
	.n {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border: 1px solid var(--line);
		border-radius: 50%;
		color: var(--quiet);
		font: 500 var(--type-subhead) / 1 var(--sans);
	}
	.done .n {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--text);
	}
	.body {
		display: grid;
		gap: var(--space-3);
		min-width: 0;
		padding-top: 0.2rem;
	}
	.body h2 {
		font: 600 var(--type-title-3) / 1.3 var(--sans);
		letter-spacing: -0.01em;
	}
	.chosen {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--space-4);
		align-items: center;
		padding: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	.chosen img {
		width: 4.5rem;
		height: 4.5rem;
		border-radius: var(--radius-s);
		object-fit: cover;
	}
	.chosen:not(:has(img)) {
		grid-template-columns: 1fr;
	}
	.name {
		font-size: var(--type-serif-card);
		line-height: 1.05;
	}
	.change {
		display: inline-block;
		margin-top: var(--space-1);
		font-size: var(--type-subhead);
		font-weight: 500;
		text-decoration: none;
	}
	.picks,
	.nights {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.pick {
		position: relative;
	}
	.pick input {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		pointer-events: auto;
	}
	.answer {
		font: 600 var(--type-title-1) / 1.1 var(--sans);
		letter-spacing: -0.02em;
	}
	.answer.tone-plain {
		color: var(--text);
	}
	.big {
		font: 400 var(--type-serif-section) / 1 var(--serif);
		font-variant-numeric: tabular-nums;
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.itinerary {
		display: grid;
		gap: var(--space-4);
		padding: 0;
		list-style: none;
	}
	.itinerary li {
		display: grid;
		grid-template-columns: 5.5rem 1fr;
		gap: var(--space-3);
	}
	.time {
		padding-top: 0.05rem;
		font-weight: 600;
	}
	.itinerary p {
		font-size: var(--type-subhead);
	}
	.cautions {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) var(--space-4) var(--space-3) var(--space-6);
		border-radius: var(--radius-m);
		background: color-mix(in srgb, var(--sodium) 7%, transparent);
		color: var(--text);
		font-size: var(--type-subhead);
	}
	.cautions li::marker {
		color: var(--sodium);
	}
</style>
