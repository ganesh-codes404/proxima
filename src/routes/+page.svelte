<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import type { HourWeather, Result } from '#lib/core/contracts.ts';
	import { roundPoint } from '#lib/core/location.ts';
	import { addDays, nightOf } from '#lib/core/night.ts';
	import { night as nightAt, tonight } from '#lib/sky/engine.ts';
	import { eveningOf, planetHours, planets, whatToSee, type ThingToSee } from '#lib/tonight/looking.ts';
	import * as words from '#lib/tonight/words.ts';
	import { nextGood, yearAhead } from '#lib/coming-up/calendar.ts';
	import { loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import { dayOnly, inSentence } from '#lib/coming-up/words.ts';
	import Header from '#lib/ui/Header.svelte';
	import { place } from '#lib/ui/place.svelte.ts';
	import SkyPanel, { type Gaze } from '#lib/ui/SkyPanel.svelte';
	import TimeSlider from '#lib/ui/TimeSlider.svelte';
	import { judge, viewingHours } from '#lib/verdict/verdict.ts';
	import { createWeatherProvider } from '#lib/weather/client.ts';

	const weatherProvider = createWeatherProvider();
	const ASK_AGAIN_AFTER = 3_600_000;

	const city = $derived(place.city);
	const now = $derived(place.now);
	let chosenDate = $state<string | null>(null);
	let chosenTime = $state.raw<Date | null>(null);
	let chosenGaze = $state.raw<Gaze | null>(null);
	let weather = $state.raw<Result<HourWeather[]> | null>(null); // null while asking
	let askedAt = 0;
	let askedFor = '';

	const firstNight = $derived(now && tonight(city.at, now));
	const hours = $derived(weather?.ok ? weather.data : []);
	const week = $derived.by(() => {
		if (!firstNight || !now) return [];
		const time = now;
		return Array.from({ length: 7 }, (_, i) => {
			const night = i ? nightAt(city.at, addDays(firstNight.date, i)) : firstNight;
			return { night, date: night.date, isTonight: i === 0, outlook: judge(night, hours, time) };
		});
	});
	const shown = $derived(week.find(({ date }) => date === chosenDate) ?? week[0]);
	const outlook = $derived(shown?.outlook.known ? shown.outlook : null);
	const best = $derived(outlook?.best ?? null);
	const planetTimes = $derived(shown ? planets.map((planet) => ({ planet, up: planetHours(planet, city.at, shown.night) })) : []);
	const evening = $derived(shown && now && eveningOf(shown.night, best, now));
	const things = $derived(evening ? whatToSee(city.at, evening) : []);
	const seen = $derived(evening && words.conditions(hours, evening));

	const time = $derived.by(() => {
		if (!shown || !now) return null;
		if (chosenTime) return chosenTime;
		const viewing = viewingHours(shown.night);
		if (!viewing) return now;
		if (shown.isTonight && now > viewing.from) return now;
		return new Date((best ?? viewing).from.getTime() + 30 * 60_000);
	});
	const thisHour = $derived(
		time && hours.find((hour) => Date.parse(hour.time) <= time.getTime() && time.getTime() < Date.parse(hour.time) + 3_600_000)
	);
	// Until someone chooses, face the first thing worth seeing that is up. The key is plain text, so the
	// view turns when the night, town or suggestions change, and not on every tick of the clock.
	const openingKey = $derived([shown?.date, city.id, ...things.map((thing) => thing.id)].join());
	const opening = $derived<Gaze>({ ids: openingKey.split(',').slice(2) });

	async function askWeather() {
		askedAt = Date.now();
		const asked = city;
		askedFor = asked.id;
		const answer = await weatherProvider.forecast(roundPoint(asked.at));
		if (asked.id !== city.id) return; // the city changed while waiting
		// Keep showing a forecast we already have if a later refresh fails.
		if (answer.ok || !weather?.ok) weather = answer;
	}
	function tryAgain() {
		weather = null;
		void askWeather();
	}
	function chooseNight(date: string) {
		chosenDate = date;
		chosenTime = chosenGaze = null;
	}

	// Runs when the page opens, when the town changes, and every minute after that.
	$effect(() => {
		const { city, now } = place;
		if (!now) return;
		untrack(() => {
			if (city.id !== askedFor) {
				chosenDate = chosenTime = chosenGaze = null;
				tryAgain();
			} else if (Date.now() - askedAt > ASK_AGAIN_AFTER) void askWeather();
			if (chosenDate && chosenDate < nightOf(now)) chooseNight(nightOf(now));
		});
	});

	let records = $state.raw<ClearNights | null>(null);
	onMount(() => {
		void loadClearNights().then((loaded) => (records = loaded), () => {});
		const backOnline = () => void (weather?.ok || tryAgain());
		window.addEventListener('online', backOnline);
		return () => window.removeEventListener('online', backOnline);
	});
	const today = $derived(firstNight?.date);
	const nextEvent = $derived(today && records ? nextGood(yearAhead(city.at, new Date(), records)) : null);

	let top: HTMLElement;
	async function findInSky(thing: ThingToSee) {
		chosenTime = thing.time;
		chosenGaze = { ids: [thing.id] };
		await tick();
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		top.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
		top.focus({ preventScroll: true });
	}

	const nightWord = $derived(shown?.isTonight ? 'tonight' : shown ? `on ${words.weekday(shown.date)}` : '');
	const clockOr = (moment: Date | null) => (moment ? words.clock(moment) : 'Not this night');
</script>

<svelte:head>
	<title>Cosmos: is tonight worth it?</title>
	<meta name="description" content="Find out if tonight's sky over your Indian town is worth stepping out for, and what to look for." />
	<meta name="theme-color" content="#070d22" />
</svelte:head>

<div class="top" bind:this={top} tabindex="-1">
	<SkyPanel
		{city}
		{time}
		{things}
		gaze={chosenGaze ?? opening}
		cloudPct={thisHour?.cloudPct ?? null}
		haze={thisHour?.haze ?? null}
	>
		<Header />
		<div class="answer">
			{#if !shown}
				<h1>Is tonight worth it?</h1>
				<p>Working out tonight's sky…</p>
				<noscript><p>Cosmos works out the sky in your browser, so it needs JavaScript.</p></noscript>
			{:else if !weather}
				<h1>Is {shown.isTonight ? 'tonight' : words.weekday(shown.date)} worth it?</h1>
				<p role="status">Checking the clouds over {city.name}…</p>
			{:else}
				<h1>{words.headline(shown.outlook, things, shown)}</h1>
				<p role="status">
					{#if shown.outlook.known && best}
						{words.bestHours(best, now!)}
					{:else if shown.outlook.known}
						{words.betterNight(week, shown.date)}
					{:else if shown.outlook.reason === 'nearly-over'}
						Choose another night below.
					{:else}
						The sky is still right. Only the weather is missing.
					{/if}
				</p>
			{/if}
		</div>
	</SkyPanel>
</div>

<main>
	{#if shown && time && now}
		<TimeSlider night={shown.night} {time} weather={hours} onchange={(next) => (chosenTime = next)} />

		<fieldset class="nights">
			<legend>Choose a night</legend>
			<div>
				{#each week as { date, isTonight, outlook } (date)}
					<label>
						<input type="radio" name="night" value={date} checked={date === shown.date} onchange={() => chooseNight(date)} />
						<span>{isTonight ? 'Tonight' : words.weekday(date, 'short')}</span>
						<small>{outlook.known ? words.verdictWord[outlook.verdict] : weather ? 'Unknown' : '…'}</small>
					</label>
				{/each}
			</div>
		</fieldset>

		<section>
			{#if weather && !weather.ok}
				<h2>The cloud forecast is missing</h2>
				<p>{words.weatherTrouble(weather.reason)}</p>
				<button type="button" class="text-button" onclick={tryAgain}>Try again</button>
			{:else if outlook && seen}
				<h2>Why {words.verdictWord[outlook.verdict].toLowerCase()}?</h2>
				{#each outlook.reasons as reason (reason)}
					<p>
						{words.explain(reason, seen, shown.night, best)}
						{#if reason === 'bright-moon'}<a href="/learn/milky-way">What is the Milky Way?</a>{/if}
					</p>
				{/each}
				<dl class="weather">
					<div><dt>Cloud</dt><dd>{words.range(seen.cloud)}</dd></div>
					<div><dt>Chance of rain</dt><dd>{seen.rain ? `Up to ${seen.rain}%` : 'None expected'}</dd></div>
					<div><dt>Haze</dt><dd>{seen.haze === null ? 'Not known yet' : words.hazeWord(seen.haze)}</dd></div>
				</dl>
				{#if !outlook.hazeKnown}
					<p class="quiet">There is no haze forecast for this night yet, so it is not counted.</p>
				{/if}
			{:else if weather}
				<h2>No verdict for this night</h2>
				<p>
					{!shown.outlook.known && shown.outlook.reason === 'nearly-over'
						? 'The sky is about to get light.'
						: 'The forecast does not cover enough of this night yet.'}
				</p>
			{/if}
			{#if weather?.ok && evening}
				<p class="quiet">
					For {words.clock(evening.from)} to {words.clock(evening.until)}.
					<a href={weather.provenance.url}>Weather data by Open-Meteo.com</a>, fetched {words.ago(new Date(weather.provenance.asOf), now)}.
				</p>
				<p><a href="/learn/good-nights">Why are some nights better?</a></p>
				<details>
					<summary>How Cosmos decides</summary>
					<p>
						<strong>Worth it</strong> means at least two hours in a row, starting before 1 am, with cloud at 30% or less, rain unlikely and the
						air fairly clean. <strong>Maybe</strong> means patchy cloud, some haze, a small chance of rain, or a sky that only clears late.
						<strong>Skip</strong> means none of that. These rules are a starting point, and a forecast can be wrong, so look up before you go.
					</p>
				</details>
			{/if}
		</section>

		{#if things.length}
			<section>
				<h2>What to look for</h2>
				{#if shown.outlook.known && shown.outlook.verdict === 'skip'}
					<p class="quiet">If the sky clears after all, try these.</p>
				{/if}
				<ul class="things">
					{#each things as thing (thing.id)}
						<li>
							<h3>{thing.name}</h3>
							<p class="where">Around {words.roughly(thing.time)}, {words.whereabouts(thing)}</p>
							<p>{thing.what} {thing.find}</p>
							<button type="button" class="text-button" aria-label="Show {thing.name} in the sky" onclick={() => findInSky(thing)}>
								Show in the sky
							</button>
						</li>
					{/each}
				</ul>
				<p class="more"><a href="/learn/without-a-telescope">What else can I see without a telescope?</a></p>
			</section>
		{/if}

		<section>
			<h2>Moon, planets and darkness</h2>
			<p>
				The Moon is {Math.round(shown.night.moonLit * 100)}% lit {nightWord}.
				{#if shown.night.darkFrom && shown.night.darkUntil}
					The sky is fully dark from {words.clock(shown.night.darkFrom)} to {words.clock(shown.night.darkUntil)}.
				{/if}
			</p>
			<dl>
				<div><dt>Moon rises</dt><dd>{clockOr(shown.night.moonrise)}</dd></div>
				<div><dt>Moon sets</dt><dd>{clockOr(shown.night.moonset)}</dd></div>
				{#each planetTimes as { planet, up } (planet)}
					<div><dt>{planet}</dt><dd>{up ? `${words.clock(up.from)} to ${words.clock(up.until)}` : 'Not visible'}</dd></div>
				{/each}
			</dl>
			<p class="quiet">Planet times are when each one is well clear of the horizon in a dark sky.</p>
			<p><a href="/learn/moon-phases">Why does the Moon change shape?</a></p>
		</section>

		{#if nextEvent}
			<section>
				<h2>Coming up</h2>
				<p>
					{nextEvent.rating === 'worth-it' ? 'The next event worth planning for is' : 'The next event that might be worth it is'}
					{inSentence(nextEvent.event)}, {dayOnly(nextEvent)}.
				</p>
				<p><a href="/coming-up">See the next 12 months</a></p>
			</section>
		{/if}

		<footer>
			<p>
				The sky is worked out on your device for {city.name} on {words.fullDate(shown.date)}. The Moon and planets are drawn larger than they look,
				and the boulders are only a drawing. From a bright city street you will see fewer stars than this.
			</p>
			<p>
				Stars: <a href="https://github.com/ofrohn/d3-celestial">d3-celestial</a>. Towns: <a href="https://www.geonames.org/">GeoNames</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
			</p>
		</footer>
	{/if}
</main>

<style>
	.top:focus {
		outline: none;
	}
	.answer,
	main {
		width: 100%;
		max-width: 44rem;
		margin: 0 auto;
		padding-inline: 1.25rem;
	}
	.answer {
		text-shadow: 0 0 14px #070d22, 0 0 4px #070d22;
	}
	h1 {
		max-width: 15em;
		margin-top: 0.25rem;
		font-size: clamp(2.1rem, 1.4rem + 3.2vw, 3.25rem);
		line-height: 1.08;
	}
	.answer p {
		margin-top: 0.5rem;
		font-size: 1.1875rem;
	}
	main {
		padding-block: 1rem 3rem;
	}
	section {
		margin-top: 2.75rem;
	}
	h2 {
		margin-bottom: 0.6rem;
		font-size: 1.625rem;
	}
	h3 {
		font-size: 1.25rem;
	}
	section > p + p {
		margin-top: 0.4rem;
	}
	.where,
	footer {
		color: var(--quiet);
	}
	.nights {
		min-width: 0;
		margin: 1.75rem 0 0;
		padding: 0;
		border: 0;
	}
	.nights legend {
		padding: 0;
		color: var(--quiet);
	}
	.nights div {
		display: flex;
		margin-inline: -1.25rem;
		padding: 0.4rem 1.25rem;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.nights label {
		position: relative;
		flex: 1 0 4.6rem;
		padding: 0.35rem 0.25rem 0.5rem;
		border-bottom: 2px solid var(--line);
		text-align: center;
		cursor: pointer;
	}
	.nights input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.nights span,
	.nights small {
		display: block;
		line-height: 1.35;
	}
	.nights small {
		color: var(--quiet);
		font-size: 0.875rem;
	}
	.nights label:has(:checked) {
		border-color: var(--amber);
	}
	.nights label:has(:checked) span {
		font-weight: 600;
	}
	.nights label:has(:focus-visible) {
		outline: 3px solid var(--amber);
		outline-offset: -3px;
		border-radius: 6px;
	}
	dl {
		margin: 0.9rem 0;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.5rem 0;
		border-bottom: 1px solid var(--line);
	}
	dt {
		color: var(--quiet);
	}
	dd {
		margin: 0;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	summary {
		min-height: 2.75rem;
		padding-top: 0.6rem;
		color: var(--amber);
		cursor: pointer;
	}
	.things {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.more {
		margin-top: 1.25rem;
	}
	.things li + li {
		margin-top: 1.5rem;
	}
	footer {
		margin-top: 3rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--line);
		font-size: 0.9375rem;
	}
	footer p + p {
		margin-top: 0.6rem;
	}
</style>
