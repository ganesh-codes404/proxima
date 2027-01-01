<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import type { HourWeather, Result } from '#lib/core/contracts.ts';
	import { roundPoint } from '#lib/core/location.ts';
	import { addDays, nightOf } from '#lib/core/night.ts';
	import { night as nightAt, tonight } from '#lib/sky/engine.ts';
	import { eveningOf, planetHours, planets, whatToSee, type ThingToSee } from '#lib/tonight/looking.ts';
	import * as words from '#lib/tonight/words.ts';
	import { yearAhead, type Entry } from '#lib/coming-up/calendar.ts';
	import { loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import { isApp } from '#lib/app.ts';
	import { litAt } from '#lib/coming-up/calendar.ts';
	import { kmFrom, loadCatalogue, loadPhotos, type Photos, type Place } from '#lib/places/catalogue.ts';
	import { skyPhoto, type SkyPhotoKey } from '#lib/places/sky-photos.ts';
	import { bestWindow, chanceFor } from '#lib/tonight/chances.ts';
	import ClearChance from '#lib/ui/ClearChance.svelte';
	import EventCard from '#lib/ui/EventCard.svelte';
	import MoonFace from '#lib/ui/MoonFace.svelte';
	import PlaceCard from '#lib/ui/PlaceCard.svelte';
	import PlaceSearch from '#lib/ui/PlaceSearch.svelte';
	import { place } from '#lib/ui/place.svelte.ts';
	import SkyPanel, { type Gaze } from '#lib/ui/SkyPanel.svelte';
	import StarsTonight from '#lib/ui/StarsTonight.svelte';
	import { hourAt } from '#lib/planner/haze.ts';
	import { judge, viewingHours } from '#lib/verdict/verdict.ts';
	import { createWeatherProvider } from '#lib/weather/client.ts';
	import { createPhoneWeatherProvider } from '#lib/weather/on-phone.ts';

	// Home: what Cosmos is for, in the first few seconds. The real sky over your town on the night you choose, a way to
	// find somewhere to see it from, and what is worth going out for. Everything is worked out on this device; only
	// the forecast for the town's 10 km square is asked for.

	const weatherProvider = isApp ? createPhoneWeatherProvider() : createWeatherProvider();
	const ASK_AGAIN_AFTER = 3_600_000;
	const NEAR_KM = 260;

	type When = 'tonight' | 'tomorrow' | 'weekend';
	const city = $derived(place.city);
	const now = $derived(place.now);
	let when = $state<When>('tonight');
	let chosenGaze = $state.raw<Gaze | null>(null);
	let chosenTime = $state.raw<Date | null>(null);
	let weather = $state.raw<Result<HourWeather[]> | null>(null); // null while asking
	let askedAt = 0;
	let askedFor = '';

	const addHours = (date: string, hours: number) => new Date(Date.parse(`${date}T15:00:00Z`) + hours * 3_600_000);
	const firstNight = $derived(now && tonight(city.at, now));
	const hours = $derived(weather?.ok ? weather.data : []);
	const week = $derived.by(() => {
		if (!firstNight || !now) return [];
		const time = now;
		return Array.from({ length: 7 }, (_, i) => {
			const night = i ? nightAt(city.at, addDays(firstNight.date, i)) : firstNight;
			return { night, date: night.date, isTonight: i === 0, outlook: judge(night, hours, time), growing: litAt(addHours(night.date, 1)) > litAt(addHours(night.date, 0)) };
		});
	});
	/** Saturday night is the weekend's night; on a Saturday, that is tonight. */
	const weekendDate = $derived(week.find(({ date }) => new Date(`${date}T12:00:00Z`).getUTCDay() === 6)?.date ?? null);
	const chosenDate = $derived(when === 'tonight' ? week[0]?.date : when === 'tomorrow' ? week[1]?.date : weekendDate);
	const shown = $derived(week.find(({ date }) => date === chosenDate) ?? week[0]);
	const outlook = $derived(shown?.outlook.known ? shown.outlook : null);
	const best = $derived(outlook?.best ?? null);
	const evening = $derived(shown && now && eveningOf(shown.night, best, now));
	const things = $derived(evening ? whatToSee(city.at, evening) : []);
	const seen = $derived(evening && words.conditions(hours, evening));
	const planetTimes = $derived(shown ? planets.map((planet) => ({ planet, up: planetHours(planet, city.at, shown.night) })) : []);

	/** The chance of a clear evening, or of clear hours before dawn when those are much likelier: from the four models up to a week ahead. */
	const chance = $derived.by(() => {
		if (!shown || !firstNight) return null;
		const ask = (window: 'evening' | 'beforeDawn') =>
			chanceFor({ hours, outlook: null, file: records, at: city.at, date: shown.date, today: firstNight.date, window });
		return bestWindow(ask('evening'), ask('beforeDawn'));
	});

	/** The night in one plain line: the answer, then when. */
	const verdict = $derived.by(() => {
		if (!shown) return null;
		const o = shown.outlook;
		if (!weather) return { answer: 'Checking the clouds…', tone: 'plain', line: `Asking for the forecast over ${city.name}.` };
		if (!o.known) {
			if (o.reason === 'nearly-over') return { answer: 'Nearly morning', tone: 'plain', line: 'The sky is about to get light. Tomorrow night is next.' };
			return { answer: 'Forecast not ready', tone: 'plain', line: weather.ok ? 'The forecast does not reach this night yet. The sky itself is below.' : words.weatherTrouble(weather.reason) };
		}
		const from = best ? words.clock(best.from) : null;
		if (o.verdict === 'worth-it') return { answer: from ? `Worth it from ${from}` : 'Worth it', tone: 'yes', line: words.forWhat(o, things) ?? 'A clear, dark stretch of sky.' };
		if (o.verdict === 'maybe') return { answer: from ? `Maybe, from ${from}` : 'Maybe', tone: 'maybe', line: words.forWhat(o, things) ?? 'Some cloud or haze may get in the way.' };
		return { answer: shown.isTonight ? 'Not tonight' : 'Skip this night', tone: 'no', line: words.betterNight(week, shown.date) ?? 'Cloud or rain are likely through the dark hours.' };
	});

	// The moment the sky is shown at until someone chooses: now, or half an hour into the best hours.
	const moment = $derived.by(() => {
		if (!shown || !now) return null;
		const viewing = viewingHours(shown.night);
		if (!viewing) return now;
		if (shown.isTonight && now > viewing.from) return now;
		return new Date((best ?? viewing).from.getTime() + 30 * 60_000);
	});
	const time = $derived(chosenTime ?? moment);
	const thisHour = $derived(
		time && hours.find((hour) => Date.parse(hour.time) <= time.getTime() && time.getTime() < Date.parse(hour.time) + 3_600_000)
	);
	const openingKey = $derived([shown?.date, city.id, ...things.map((thing) => thing.id)].join());
	const opening = $derived<Gaze>({ ids: openingKey.split(',').slice(2) });

	async function askWeather() {
		askedAt = Date.now();
		const asked = city;
		askedFor = asked.id;
		const answer = await weatherProvider.forecast(roundPoint(asked.at));
		if (asked.id !== city.id) return;
		if (answer.ok || !weather?.ok) weather = answer;
	}
	function tryAgain() {
		weather = null;
		void askWeather();
	}
	function choose(next: When) {
		when = next;
		chosenTime = chosenGaze = null;
	}
	$effect(() => {
		const { city, now } = place;
		if (!now) return;
		untrack(() => {
			if (city.id !== askedFor) {
				chosenTime = chosenGaze = null;
				tryAgain();
			} else if (Date.now() - askedAt > ASK_AGAIN_AFTER) void askWeather();
		});
	});

	let records = $state.raw<ClearNights | null>(null);
	let catalogue = $state.raw<Place[] | null>(null);
	let photos = $state.raw<Record<string, Photos>>({});
	let catalogueFailed = $state(false);
	onMount(() => {
		void loadClearNights().then((loaded) => (records = loaded), () => {});
		void loadCatalogue().then((loaded) => (catalogue = loaded), () => (catalogueFailed = true));
		void loadPhotos().then((loaded) => (photos = loaded), () => {});
		const backOnline = () => void (weather?.ok || tryAgain());
		window.addEventListener('online', backOnline);
		return () => window.removeEventListener('online', backOnline);
	});
	const upcoming = $derived<Entry[]>(firstNight && records ? yearAhead(city.at, new Date(), records).filter(({ rating }) => rating !== 'skip').slice(0, 3) : []);

	/** The dark places within a long day's drive: those someone has photographed first, then the darkest, then the nearest. */
	const nearby = $derived.by(() => {
		if (!catalogue) return [];
		const rank = { excellent: 0, good: 1, 'some-glow': 2, bright: 3 } as const;
		return catalogue
			.map((p) => ({ place: p, km: kmFrom(p, city.at) }))
			.filter(({ km, place }) => km <= NEAR_KM && (place.level === 'excellent' || place.level === 'good'))
			.toSorted((a, b) => Number(!photos[a.place.id]) - Number(!photos[b.place.id]) || rank[a.place.level] - rank[b.place.level] || a.km - b.km)
			.slice(0, 8);
	});

	let top: HTMLElement;
	async function findInSky(thing: ThingToSee) {
		chosenTime = thing.time;
		chosenGaze = { ids: [thing.id] };
		await tick();
		top.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
	}

	const kinds: { key: SkyPhotoKey; name: string; href: string; line: string }[] = [
		{ key: 'dark-skies', name: 'Dark skies', href: '/explore#f=dark', line: 'Places far from town light' },
		{ key: 'meteors', name: 'Meteor showers', href: '/events#meteors', line: 'Shooting stars, by the dozen' },
		{ key: 'moon', name: 'Moon watching', href: '/events#moon', line: 'Phases, eclipses, moonrise' },
		{ key: 'planets', name: 'Planets', href: '/events#planets', line: 'Which are up, and when' },
		{ key: 'milky-way', name: 'Milky Way', href: '/events#milky-way', line: 'The best months and places' }
	];
	const whenWords: Record<When, string> = { tonight: 'Tonight', tomorrow: 'Tomorrow', weekend: 'This weekend' };
	const nightName = $derived(shown?.isTonight ? 'Tonight' : shown ? words.weekday(shown.date) : 'Tonight');
	const clockOr = (moment: Date | null) => (moment ? words.clock(moment) : 'Not this night');
	const hero = skyPhoto('hero');
</script>

<svelte:head>
	<title>Cosmos: find beautiful night skies</title>
	<meta name="description" content="Find beautiful night skies near you, discover dark places to go, and plan a night under the stars, anywhere in India." />
	<meta name="theme-color" content="#080d18" />
</svelte:head>

<div class="hero" bind:this={top}>
	<SkyPanel {city} {time} {things} gaze={chosenGaze ?? opening} cloudPct={thisHour?.cloudPct ?? null} haze={thisHour?.haze ?? null} opening>
		<div class="intro">
			<h1>The universe is closer than you think.</h1>
			<p class="lede">Find beautiful night skies, discover incredible places and plan your next adventure.</p>
			<div class="find">
				<PlaceSearch large />
				<div class="when" role="group" aria-label="Which night">
					{#each Object.entries(whenWords) as [value, label] (value)}
						<button type="button" class="chip" aria-pressed={when === value} onclick={() => choose(value as When)}>{label}</button>
					{/each}
				</div>
			</div>
		</div>
	</SkyPanel>
</div>

<main class="page">
	<!-- Tonight's sky, in words: the answer for the chosen night, why, and what to look for. -->
	<section class="tonight" aria-labelledby="tonight-heading">
		<div class="tonight-head">
			<div>
				<h2 id="tonight-heading">{nightName} in {city.name}</h2>
				{#if shown}<p class="quiet">{words.fullDate(shown.date)}</p>{/if}
			</div>
			<a class="btn" href="/explore#f=dark{chosenDate ? `&date=${chosenDate}` : ''}">Find a dark place</a>
		</div>

		{#if !shown}
			<div class="verdict loading-block" style:height="7rem" aria-hidden="true"></div>
			<p class="unseen" role="status">Working out the sky…</p>
			<noscript><p>Cosmos works out the sky on your device, so it needs JavaScript.</p></noscript>
		{:else if verdict}
			<div class="verdict">
				<p class={['answer', `tone-${verdict.tone}`]} role="status">{verdict.answer}</p>
				<p class="line">{verdict.line}</p>
				{#if chance && weather}<div class="chance"><ClearChance {chance} /></div>{/if}
				{#if weather && !weather.ok}
					<button type="button" class="btn quiet-btn" onclick={tryAgain}>Try again</button>
				{/if}
			</div>

			{#if seen && outlook}
				<dl class="glance">
					{#each words.glance(seen, shown.night.moonLit) as fact (fact.name)}
						<div>
							<dt>{fact.name}</dt>
							<dd>
								{#if fact.name === 'Moon'}<i class="moon"><MoonFace lit={shown.night.moonLit} growing={shown.growing} /></i>{/if}
								{fact.word}<small>{fact.detail}</small>
							</dd>
						</div>
					{/each}
				</dl>
			{/if}

			{#if things.length}
				<div class="look">
					<h3>Look for</h3>
					<ul>
						{#each things.slice(0, 4) as thing (thing.id)}
							<li>
								<button type="button" onclick={() => findInSky(thing)}>
									<strong>{thing.name}</strong>
									<span>{words.roughly(thing.time)}, {words.whereabouts(thing)}</span>
								</button>
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			<div class="folds">
				<details class="fold">
					<summary><span>For the curious<small>The Moon, full darkness and planet times, and the forecast's numbers</small></span></summary>
					<div class="inside">
						<dl class="facts">
							<div><dt>Moon lit</dt><dd class="tech">{Math.round(shown.night.moonLit * 100)}%</dd></div>
							<div><dt>Moon rises</dt><dd class="tech">{clockOr(shown.night.moonrise)}</dd></div>
							<div><dt>Moon sets</dt><dd class="tech">{clockOr(shown.night.moonset)}</dd></div>
							<div><dt>Fully dark</dt><dd class="tech">{shown.night.darkFrom && shown.night.darkUntil ? `${words.clock(shown.night.darkFrom)} to ${words.clock(shown.night.darkUntil)}` : 'Not this night'}</dd></div>
							{#if seen}
								<div><dt>Cloud</dt><dd class="tech">{words.range(seen.cloud)}</dd></div>
								<div><dt>Chance of rain</dt><dd class="tech">{Math.round(seen.rain)}%</dd></div>
								{#if seen.haze !== null}<div><dt>Haze (aerosol depth)</dt><dd class="tech">{seen.haze.toFixed(2)}</dd></div>{/if}
								{#if seen.pm25 !== null}<div><dt>PM2.5</dt><dd class="tech">{Math.round(seen.pm25)} µg/m³</dd></div>{/if}
							{/if}
							{#each planetTimes as { planet, up } (planet)}
								<div><dt>{planet}</dt><dd class="tech">{up ? `${words.clock(up.from)} to ${words.clock(up.until)}` : 'Not visible'}</dd></div>
							{/each}
						</dl>
						{#if outlook}
							{#each outlook.reasons as reason (reason)}
								{#if seen}<p>{words.explain(reason, seen, shown.night, best)}</p>{/if}
							{/each}
						{/if}
						<p class="quiet small">“Fully dark” is astronomical darkness, when the Sun is 18° below the horizon. Planet times are when each is well clear of the horizon in a dark sky.</p>
						{#if weather?.ok && now}
							<p class="quiet small">Cloud is the mean of four weather models (Open-Meteo’s best match, ECMWF, GFS and JMA), by <a href={weather.provenance.url}>Open-Meteo.com</a>, fetched {words.ago(new Date(weather.provenance.asOf), now)}. The chance of a clear sky is fitted on every night of 2025 in the six states, against NASA POWER’s satellite record; the usual odds for each date come from 2017 to 2025.</p>
						{/if}
					</div>
				</details>
				<details class="fold">
					<summary><span>How Cosmos decides<small>What “worth it” and “maybe” mean</small></span></summary>
					<div class="inside">
						<p><strong>Worth it</strong> means at least two hours in a row, starting before 1 am, with cloud at 30% or less, rain unlikely and the air fairly clean. <strong>Maybe</strong> means patchy cloud, some haze, a small chance of rain, or a sky that only clears late. These rules are a starting point, and a forecast can be wrong, so look up before you go.</p>
					</div>
				</details>
			</div>
		{/if}
	</section>

	{#if shown}
		<div class="stars-tonight"><StarsTonight {city} {moment} haze={moment ? (hourAt(hours, moment)?.haze ?? null) : null} /></div>
	{/if}

	<!-- Five ways in, by what people want to see. -->
	<section class="kinds" aria-labelledby="kinds-heading">
		<h2 id="kinds-heading" class="unseen">What would you like to see?</h2>
		<ul class="rail">
			{#each kinds as kind (kind.key)}
				{const photo = $derived(skyPhoto(kind.key))}
				<li>
					<a href={kind.href} class="kind stays-dark">
						{#if photo}<img src={photo.card} alt="" loading="lazy" decoding="async" />{/if}
						<span class="kind-words"><strong>{kind.name}</strong><small>{kind.line}</small></span>
					</a>
				</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="near-heading">
		<div class="section-head">
			<div>
				<h2 id="near-heading">Dark skies near {city.name}</h2>
				<p>The darkest places Cosmos found within about {NEAR_KM} km. Nobody has checked them yet, so read each one before you go.</p>
			</div>
			<a href="/explore">See all</a>
		</div>
		{#if catalogueFailed}
			<p role="alert">The places did not load. Check your connection, then reload the page.</p>
		{:else if !catalogue}
			<div class="rail" aria-hidden="true">{#each [0, 1, 2] as i (i)}<div class="loading-block" style:aspect-ratio="4 / 6"></div>{/each}</div>
		{:else if nearby.length}
			<ul class="rail places">
				{#each nearby as { place: p, km }, i (p.id)}
					<li><PlaceCard place={p} photos={photos[p.id] ?? null} {km} size="rail" eager={i < 2} /></li>
				{/each}
			</ul>
		{:else}
			<div class="empty">
				<p>Cosmos has not found a dark place within {NEAR_KM} km of {city.name} yet. It maps Telangana, Andhra Pradesh, Karnataka, Tamil Nadu, Maharashtra and Kerala so far.</p>
				<a class="btn quiet-btn" href="/explore">Explore all places</a>
			</div>
		{/if}
	</section>

	<section aria-labelledby="events-heading">
		<div class="section-head">
			<div>
				<h2 id="events-heading">Coming up in the sky</h2>
				<p>Rated for {city.name}, with how often its skies are clear at that time of year.</p>
			</div>
			<a href="/events">All events</a>
		</div>
		{#if !records}
			<div class="events-grid" aria-hidden="true">{#each [0, 1, 2] as i (i)}<div class="loading-block" style:height="16rem"></div>{/each}</div>
		{:else if upcoming.length}
			<ul class="events-grid">
				{#each upcoming as entry, i (entry.id)}<li class={{ first: i === 0 }}><EventCard {entry} town={city.name} compact={i > 0} /></li>{/each}
			</ul>
		{:else}
			<p class="quiet">Nothing in the next 12 months is worth planning for from {city.name}.</p>
		{/if}
	</section>

	<details class="fold credits">
		<summary><span>About this sky, and credits</span></summary>
		<div class="inside">
			<p class="small">The sky is worked out on your device for {city.name}. The Moon and planets are drawn larger than they look, and the Milky Way brighter, closer to what a camera sees than what eyes do. The boulders and the shapes of the clouds are only drawings.</p>
			<p class="small">Milky Way and Moon: <a href="https://svs.gsfc.nasa.gov/4851">NASA's Scientific Visualization Studio</a>, with star data from ESA/Gaia/DPAC. Stars: <a href="https://github.com/ofrohn/d3-celestial">d3-celestial</a>. Towns: <a href="https://www.geonames.org/">GeoNames</a>, CC BY 4.0.</p>
			<p class="small">Photographs of places are from Wikimedia Commons, each credited on the place's page. {#each kinds as kind (kind.key)}{const photo = $derived(skyPhoto(kind.key))}{#if photo}{kind.name}: <a href={photo.page}>{photo.author}</a>, {photo.licence}. {/if}{/each}{#if hero}Opening photograph: <a href={hero.page}>{hero.author}</a>, {hero.licence}.{/if}</p>
		</div>
	</details>
</main>

<style>
	/* The headline sits over tonight's real sky, below the header, in the page's own column. */
	.intro {
		width: 100%;
		max-width: calc(var(--page) + 2 * var(--gutter));
		margin: 0 auto;
		padding: calc(5.5rem + env(safe-area-inset-top)) var(--gutter) 0;
		text-shadow: 0 1px 24px rgb(8 13 24 / 0.6);
	}
	h1 {
		max-width: 11ch;
		font-size: var(--type-serif-hero);
		line-height: 0.96;
		letter-spacing: -0.02em;
		animation: rise 1.4s var(--ease) 0.15s both;
	}
	.lede {
		max-width: 30rem;
		margin-top: var(--space-4);
		color: #c9d3e5;
		font-size: var(--type-title-3);
		line-height: 1.4;
		animation: rise 1.4s var(--ease) 0.3s both;
	}
	.find {
		display: grid;
		gap: var(--space-3);
		max-width: 34rem;
		margin-top: var(--space-6);
		text-shadow: none;
	}
	.when {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.when .chip {
		border-color: rgb(233 237 245 / 0.28);
		background: rgb(8 13 24 / 0.35);
		color: #e9edf5;
		-webkit-backdrop-filter: blur(8px);
		backdrop-filter: blur(8px);
	}
	.when .chip[aria-pressed='true'] {
		border-color: #e9edf5;
		background: #e9edf5;
		color: #080d18;
	}
	@keyframes rise {
		from {
			opacity: 0;
			translate: 0 0.6em;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		h1,
		.lede {
			animation: none;
		}
	}

	main {
		display: grid;
		gap: var(--space-8);
		padding-top: var(--space-6);
	}
	/* Tonight */
	.tonight {
		display: grid;
		gap: var(--space-5);
		max-width: 52rem;
	}
	.tonight-head {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: var(--space-4);
	}
	.tonight-head .quiet {
		margin-top: var(--space-2);
	}
	.verdict {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
	}
	.answer {
		font: 600 var(--type-title-1) / 1.1 var(--sans);
		letter-spacing: -0.02em;
	}
	.answer.tone-plain {
		color: var(--text);
	}
	.chance {
		margin-top: var(--space-2);
	}
	.line {
		max-width: var(--measure);
		font-size: var(--type-title-3);
		line-height: 1.4;
		color: var(--text);
	}
	.glance .moon {
		display: inline-block;
		width: 1em;
		height: 1em;
		margin-right: 0.35em;
		vertical-align: -0.12em;
	}
	.look h3 {
		margin-bottom: var(--space-2);
	}
	.look ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: var(--space-2);
		padding: 0;
		list-style: none;
	}
	.look button {
		display: grid;
		gap: 0.15rem;
		width: 100%;
		min-height: 3.5rem;
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
		text-align: left;
		transition: border-color 0.2s var(--ease);
	}
	.look button:hover {
		border-color: var(--accent);
	}
	.look strong {
		font-weight: 600;
	}
	.look span {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	/* Wide screens: the answer on the left, what to look for beside it. */
	@media (min-width: 64rem) {
		.tonight {
			grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
			column-gap: var(--space-8);
			align-items: start;
			max-width: none;
		}
		.tonight-head {
			grid-column: 1 / -1;
		}
		.tonight > :global(*):not(.tonight-head):not(.look) {
			grid-column: 1;
		}
		.look {
			grid-column: 2;
			grid-row: 2 / span 3;
		}
		.look ul {
			grid-template-columns: 1fr;
		}
	}
	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
		gap: var(--space-3) var(--space-5);
	}
	.facts dt {
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	.facts dd {
		margin-top: 0.1rem;
	}

	/* The five kinds of sight */
	.kinds .rail {
		grid-auto-columns: min(42%, 13rem);
	}
	.kind {
		position: relative;
		display: block;
		overflow: hidden;
		aspect-ratio: 3 / 4;
		border-radius: var(--radius-m);
		background: linear-gradient(180deg, #121d31, #0b1220);
		color: var(--text);
		text-decoration: none;
	}
	.kind img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: scale 0.6s var(--ease);
	}
	.kind:hover img {
		scale: 1.04;
	}
	.kind::after {
		content: '';
		position: absolute;
		inset: 45% 0 0;
		background: linear-gradient(transparent, rgb(8 13 24 / 0.85));
	}
	.kind-words {
		position: absolute;
		z-index: 1;
		inset: auto var(--space-3) var(--space-3);
		display: grid;
		gap: 0.15rem;
	}
	.kind strong {
		font: 400 var(--type-serif-card) / 1 var(--serif);
	}
	.kind small {
		color: #c9d3e5;
		font-size: var(--type-footnote);
	}
	@media (min-width: 64rem) {
		.kinds .rail {
			grid-auto-flow: row;
			grid-template-columns: repeat(5, 1fr);
			margin: 0;
			padding: 0;
			overflow: visible;
		}
	}

	.places {
		grid-auto-columns: min(72%, 18rem);
	}
	.empty {
		display: grid;
		gap: var(--space-4);
		justify-items: start;
		max-width: var(--measure);
		padding: var(--space-5);
		border: 1px dashed var(--line);
		border-radius: var(--radius-m);
	}
	/* The next event large, with its photograph; the ones after it compact beside it. */
	.events-grid {
		display: grid;
		gap: var(--space-3);
		padding: 0;
		list-style: none;
	}
	.events-grid .first {
		margin-bottom: var(--space-3);
	}
	@media (min-width: 56rem) {
		.events-grid {
			grid-template-columns: 1.2fr 1fr;
			align-items: start;
			column-gap: var(--space-6);
		}
		.events-grid .first {
			grid-row: span 3;
			margin: 0;
		}
	}
	.section-head > div {
		max-width: var(--measure);
	}
	.credits,
	.stars-tonight {
		max-width: 52rem;
	}
	@media (prefers-reduced-motion: reduce) {
		.kind img {
			transition: none;
		}
	}
</style>
