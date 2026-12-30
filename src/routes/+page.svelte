<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import band from '#content/art/milky-way-heart.webp';
	import type { HourWeather, Result } from '#lib/core/contracts.ts';
	import { roundPoint } from '#lib/core/location.ts';
	import { addDays, nightOf } from '#lib/core/night.ts';
	import { night as nightAt, tonight } from '#lib/sky/engine.ts';
	import { eveningOf, planetHours, planets, whatToSee, type ThingToSee } from '#lib/tonight/looking.ts';
	import * as words from '#lib/tonight/words.ts';
	import { nextMilkyWay, yearAhead, type Entry } from '#lib/coming-up/calendar.ts';
	import { loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import { dayAndMonth, dayOnly, eventName, ratingWord } from '#lib/coming-up/words.ts';
	import { isApp } from '#lib/app.ts';
	import { closerTo, worldFor } from '#lib/closer/worlds.ts';
	import { litAt } from '#lib/coming-up/calendar.ts';
	import BigAnswer from '#lib/ui/BigAnswer.svelte';
	import { fit } from '#lib/ui/fit.ts';
	import GlobeThumb from '#lib/ui/GlobeThumb.svelte';
	import Header from '#lib/ui/Header.svelte';
	import MoonFace from '#lib/ui/MoonFace.svelte';
	import { place } from '#lib/ui/place.svelte.ts';
	import SkyPanel, { type Gaze } from '#lib/ui/SkyPanel.svelte';
	import StarsTonight from '#lib/ui/StarsTonight.svelte';
	import { hourAt } from '#lib/planner/haze.ts';
	import TimeSlider from '#lib/ui/TimeSlider.svelte';
	import { judge, viewingHours } from '#lib/verdict/verdict.ts';
	import { createWeatherProvider } from '#lib/weather/client.ts';
	import { createPhoneWeatherProvider } from '#lib/weather/on-phone.ts';

	const weatherProvider = isApp ? createPhoneWeatherProvider() : createWeatherProvider();
	const ASK_AGAIN_AFTER = 3_600_000;

	const city = $derived(place.city);
	const now = $derived(place.now);
	let chosenDate = $state<string | null>(null);
	let chosenTime = $state.raw<Date | null>(null);
	let chosenGaze = $state.raw<Gaze | null>(null);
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
	const shown = $derived(week.find(({ date }) => date === chosenDate) ?? week[0]);
	const outlook = $derived(shown?.outlook.known ? shown.outlook : null);
	const best = $derived(outlook?.best ?? null);
	const planetTimes = $derived(shown ? planets.map((planet) => ({ planet, up: planetHours(planet, city.at, shown.night) })) : []);
	const evening = $derived(shown && now && eveningOf(shown.night, best, now));
	const things = $derived(evening ? whatToSee(city.at, evening) : []);
	const reply = $derived(shown ? words.shortAnswer(shown.outlook, shown) : null);
	const goFor = $derived(shown ? words.forWhat(shown.outlook, things) : null);
	const seen = $derived(evening && words.conditions(hours, evening));

	// The moment the night is shown at until someone chooses a time: now, or half an hour into the best hours.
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
		stop();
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
	// The next three events worth a look, from the same year of events as the Events screen.
	const upcoming = $derived<Entry[]>(today && records ? yearAhead(city.at, new Date(), records).filter(({ rating }) => rating !== 'skip').slice(0, 3) : []);

	// Playing runs from now, or from sunset, to sunrise in about half a minute.
	let playing = $state(false);
	let playFrame = 0;
	function stop() {
		playing = false;
		cancelAnimationFrame(playFrame);
	}
	function play() {
		if (playing) return stop();
		if (!shown?.night.sunset || !shown.night.sunrise || !time) return;
		const [from, until] = [shown.night.sunset.getTime(), shown.night.sunrise.getTime()];
		let at = time.getTime() > until - 1_800_000 ? from : Math.max(from, time.getTime());
		playing = true;
		let before = performance.now();
		const step = (now: number) => {
			at += (Math.min(60, now - before) / 28_000) * (until - from);
			before = now;
			chosenTime = new Date(Math.min(at, until));
			if (at >= until) stop();
			else playFrame = requestAnimationFrame(step);
		};
		playFrame = requestAnimationFrame(step);
	}
	onMount(() => stop);

	const galaxyNight = $derived(today ? nextMilkyWay(city.at, new Date()) : null);

	let top: HTMLElement;
	async function findInSky(thing: ThingToSee) {
		stop();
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
	<meta name="theme-color" content="#070910" />
</svelte:head>

<div class="top" bind:this={top} tabindex="-1">
	<SkyPanel
		{city}
		{time}
		{things}
		gaze={chosenGaze ?? opening}
		cloudPct={thisHour?.cloudPct ?? null}
		haze={thisHour?.haze ?? null}
		opening
	>
		<Header />
		<div class="answer">
			<p class="dateline">{shown ? `${words.fullDate(shown.date)}, ${city.name}` : city.name}</p>
			<h1 class="title" {@attach fit(64)}><span>The night is yours.</span></h1>
			{#if !shown}
				<BigAnswer ask="Is tonight worth it?" answer="Looking…" heading={false}>
					<p>Working out tonight's sky…</p>
					<noscript><p>Cosmos works out the sky in your browser, so it needs JavaScript.</p></noscript>
				</BigAnswer>
			{:else if !weather}
				<BigAnswer ask={words.askFor(shown)} answer="Checking…" heading={false} largest={80}>
					<p role="status">Checking the clouds over {city.name}…</p>
				</BigAnswer>
			{:else if reply}
				<BigAnswer ask={words.askFor(shown)} answer={reply.answer} tone={reply.tone} heading={false} largest={88}>
					{#if goFor}<p class="for">{goFor}</p>{/if}
					<p class="hours" role="status">
						{#if shown.outlook.known && best}
							{words.bestHours(best, now!)}
						{:else if shown.outlook.known}
							{words.betterNight(week, shown.date) ?? 'Choose another night below.'}
						{:else if shown.outlook.reason === 'nearly-over'}
							Choose another night below.
						{:else}
							The sky is still right. Only the weather is missing.
						{/if}
					</p>
				</BigAnswer>
			{/if}
		</div>
		{#snippet tools()}
			{#if shown && time}
				<TimeSlider
					night={shown.night}
					{time}
					weather={hours}
					{playing}
					onplay={play}
					onchange={(next) => {
						stop();
						chosenTime = next;
					}}
				/>
			{/if}
		{/snippet}
	</SkyPanel>
</div>

<main>
	{#if shown && time && now}
		<fieldset class="nights">
			<legend>This week</legend>
			<div>
				{#each week as { date, isTonight, outlook, night, growing } (date)}
					<label class={outlook.known ? outlook.verdict : ''}>
						<input type="radio" name="night" value={date} checked={date === shown.date} onchange={() => chooseNight(date)} />
						<span>{isTonight ? 'Tonight' : words.weekday(date, 'short')}</span>
						<i><MoonFace lit={night.moonLit} {growing} /></i>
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
				<h2>{{ yes: 'Why yes?', maybe: 'Why maybe?', no: 'Why not?', plain: 'Why?' }[reply?.tone ?? 'plain']}</h2>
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
				{#each outlook.reasons as reason (reason)}
					<p>
						{words.explain(reason, seen, shown.night, best)}
						{#if reason === 'bright-moon'}<a href="/learn/milky-way">What is the Milky Way?</a>{/if}
					</p>
				{/each}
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

		<StarsTonight {city} {moment} haze={moment ? (hourAt(hours, moment)?.haze ?? null) : null} />

		{#if things.length}
			<section>
				<h2>What to look for</h2>
				{#if shown.outlook.known && shown.outlook.verdict === 'skip'}
					<p class="quiet">If the sky clears after all, try these.</p>
				{/if}
				<ul class="things">
					{#each things as thing (thing.id)}
						<li>
							<div class="picture">
								{#if worldFor(thing.id)}
									<a href={closerTo(thing.id)} tabindex="-1" aria-hidden="true"><GlobeThumb world={worldFor(thing.id)!} {city} time={thing.time} size={120} /></a>
								{:else}
									<svg viewBox="0 0 80 80" aria-hidden="true"><path d="M22 18l8 20M58 16l-6 24M30 38l11 3 11-1M34 58l7-17 11-1 8 20" /><g>{#each [[22, 18], [58, 16], [30, 38], [41, 41], [52, 40], [34, 58], [60, 60]] as [x, y], i (i)}<circle cx={x} cy={y} r={i > 1 && i < 5 ? 1.8 : 2.6} />{/each}</g></svg>
								{/if}
							</div>
							<h3>{thing.name}</h3>
							<p class="when">{words.roughly(thing.time)}, {words.whereabouts(thing)}</p>
							<p class="about">{thing.what} {thing.find}</p>
							<p class="actions">
								<button type="button" class="text-button" aria-label="Show {thing.name} in the sky" onclick={() => findInSky(thing)}>
									Show in the sky
								</button>
								{#if closerTo(thing.id)}<a href={closerTo(thing.id)}>{thing.id === 'orion' ? 'See the nebula inside it' : 'See it up close'}</a>{/if}
							</p>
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
			<details class="times">
			<summary>Rise and set times</summary>
			<dl>
				<div><dt>Moon rises</dt><dd>{clockOr(shown.night.moonrise)}</dd></div>
				<div><dt>Moon sets</dt><dd>{clockOr(shown.night.moonset)}</dd></div>
				{#each planetTimes as { planet, up } (planet)}
					<div><dt>{planet}</dt><dd>{up ? `${words.clock(up.from)} to ${words.clock(up.until)}` : 'Not visible'}</dd></div>
				{/each}
			</dl>
			<p class="quiet">Planet times are when each one is well clear of the horizon in a dark sky.</p>
			</details>
			<p><a href="/learn/moon-phases">Why does the Moon change shape?</a></p>
		</section>

		{#if upcoming.length || galaxyNight}
			<section class="coming">
				<h2>Coming up</h2>
				{#if upcoming.length}
					<ol class="events">
						{#each upcoming as entry (entry.id)}
							<li class={entry.rating}>
								<span class="date"><b>{dayAndMonth(entry).day}</b>{dayAndMonth(entry).month}</span>
								<span class="what"><strong>{eventName(entry.event)}</strong><small>{ratingWord[entry.rating]}, {dayOnly(entry)}</small></span>
							</li>
						{/each}
					</ol>
				{/if}
				{#if galaxyNight}
					<a class="galaxy stays-dark" href="/learn/milky-way">
						<img src={band} alt="" loading="lazy" />
						<span class="display">The heart of the galaxy rises {dayOnly(galaxyNight)}</span>
						<span class="quiet">See the Milky Way as it will look that night</span>
					</a>
				{/if}
				<p><a href="/events">See every event for the next 12 months</a></p>
			</section>
		{/if}

		<footer>
			<p>
				The sky is worked out on your device for {city.name} on {words.fullDate(shown.date)}. The Moon and planets are drawn larger than they look, and the
				Milky Way brighter, closer to what a camera sees than what eyes do. The boulders, the shapes of the clouds and the city's lights are only drawings.
			</p>
			<p>
				Milky Way and Moon: <a href="https://svs.gsfc.nasa.gov/4851">NASA's Scientific Visualization Studio</a>, with star data from ESA/Gaia/DPAC. Stars: <a href="https://github.com/ofrohn/d3-celestial">d3-celestial</a>. Towns: <a href="https://www.geonames.org/">GeoNames</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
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
		max-width: 46rem;
		margin: 0 auto;
		padding-inline: 1.25rem;
	}
	.answer {
		padding-top: 0.6rem;
		text-shadow: 0 0 18px rgb(7 9 16 / 0.75);
	}
	.dateline {
		color: rgb(244 245 255 / 0.75);
		font: 400 var(--type-footnote) / 1.3 var(--numbers);
		letter-spacing: 0.02em;
	}
	/* The screen's title, edge to edge in its column (fit.ts), and the one heavy word on the page. */
	.title {
		margin: var(--space-1) 0 var(--space-3);
		font-weight: 800;
		line-height: 1;
		letter-spacing: -0.01em;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.title span {
		display: inline-block;
	}
	.answer .for {
		font-size: var(--type-title-3);
		line-height: 1.35;
	}
	.answer .hours {
		margin-top: 0.3rem;
		color: rgb(244 245 255 / 0.8);
		font: 400 var(--type-subhead) / 1.4 var(--numbers);
	}
	/* Beside the sky on wide screens, above it on phones. */
	@media (min-width: 64rem) {
		.answer {
			max-width: 80rem;
		}
	}
	main {
		padding-block: 1.25rem 3rem;
	}
	section {
		margin-top: 3.25rem;
		padding-top: 1.1rem;
		border-top: 1px solid var(--line);
	}
	h2 {
		margin-bottom: 0.8rem;
	}
	section > p + p {
		margin-top: 0.4rem;
	}
	footer {
		color: var(--quiet);
	}
	.nights {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.nights legend {
		padding: 0 0 0.5rem;
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.nights div {
		display: grid;
		grid-template-columns: repeat(7, minmax(4.9rem, 1fr));
		margin-inline: -1.25rem;
		padding: 2px 1.25rem;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.nights label {
		position: relative;
		display: grid;
		justify-items: center;
		gap: 0.45rem;
		padding: 0.7rem 0.25rem 0.75rem;
		border: 1px solid var(--line-soft);
		border-radius: var(--radius-s);
		border-left-width: 0;
		color: var(--quiet);
		font-size: var(--type-subhead);
		line-height: 1.2;
		cursor: pointer;
	}
	.nights label:first-child {
		border-left-width: 1px;
	}
	.nights i {
		width: 1.9rem;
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
	.nights small {
		font-size: var(--type-footnote);
	}
	.nights .worth-it small {
		color: var(--text);
		font-weight: 600;
	}
	.nights label:has(:checked) {
		color: var(--text);
		background: var(--accent-soft);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.nights label:has(:focus-visible) {
		outline: 2px solid var(--accent-ink);
		outline-offset: -4px;
	}
	.glance {
		margin: 0.2rem 0 1.1rem;
	}
	.glance > div {
		position: relative;
	}
	.moon {
		position: absolute;
		top: var(--space-3);
		right: var(--space-3);
		width: 1.6rem;
	}
	.times dl {
		margin: 0.9rem 0;
	}
	.times dl div {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.6rem 0;
		border-bottom: 1px solid var(--line-soft);
	}
	.times dt {
		color: var(--quiet);
	}
	.times dd {
		margin: 0;
		font-size: var(--type-subhead);
		text-align: right;
	}
	summary {
		min-height: 2.75rem;
		padding-top: 0.6rem;
		color: var(--accent-ink);
		cursor: pointer;
	}
	.things {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: min(80%, 18rem);
		gap: 0.75rem;
		margin: 1.25rem -1.25rem 0;
		padding: 0 1.25rem 0.5rem;
		overflow-x: auto;
		scroll-snap-type: x mandatory;
		scroll-padding-inline: 1.25rem;
		scrollbar-width: none;
		list-style: none;
	}
	.things li {
		display: flex;
		flex-direction: column;
		padding: 0 1rem 0.4rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		overflow: hidden;
		background: var(--raised);
		scroll-snap-align: start;
	}
	.picture {
		display: grid;
		place-items: center;
		height: 10rem;
		margin: 0 -1rem 0.75rem;
		background: radial-gradient(circle at 50% 55%, color-mix(in srgb, var(--accent) 13%, transparent), transparent 62%);
	}
	.picture svg {
		width: 6rem;
		fill: none;
		stroke: color-mix(in srgb, var(--text) 35%, transparent);
		stroke-width: 0.8;
	}
	.picture circle {
		fill: var(--text);
		stroke: none;
	}
	.when {
		margin: 0.15rem 0 0.4rem;
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.about {
		flex: 1;
		font-size: var(--type-subhead);
	}
	.more {
		margin-top: 1rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.25rem;
	}
	.actions a {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
	}
	@media (min-width: 48rem) {
		.things {
			grid-auto-flow: row;
			grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
			margin-inline: 0;
			padding-inline: 0;
			overflow: visible;
		}
	}
	.times summary {
		margin-top: 0.4rem;
	}
	.events {
		display: grid;
		margin: 0 0 var(--space-5);
		padding: 0;
		list-style: none;
	}
	.events li {
		display: grid;
		grid-template-columns: 3.5rem 1fr;
		align-items: center;
		gap: var(--space-4);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--line-soft);
	}
	.events .date {
		display: grid;
		justify-items: center;
		padding: var(--space-2) 0;
		border: 1px solid var(--line);
		border-radius: var(--radius-s);
		color: var(--quiet);
		font: 500 var(--type-caption-1) / 1.1 var(--numbers);
	}
	.events .date b {
		color: var(--text);
		font: 700 var(--type-title-2) / 1.1 var(--display);
	}
	.events .worth-it .date {
		border-color: color-mix(in srgb, var(--cyan) 50%, transparent);
	}
	.events .what {
		display: grid;
		gap: 0.1rem;
	}
	.events small {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.galaxy {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		gap: 0.6rem;
		min-height: 24rem;
		margin: 0 -1.25rem var(--space-4);
		padding: 1.25rem;
		overflow: hidden;
		isolation: isolate;
		background: var(--ground); /* the night's own dark, under the picture on a light page too */
		color: var(--text);
		text-decoration: none;
		text-shadow: 0 0 16px #000;
	}
	.galaxy img {
		position: absolute;
		z-index: -1;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		mask-image: linear-gradient(transparent, #000 22%, #000 70%, rgb(0 0 0 / 0.35));
	}
	.galaxy .display {
		max-width: 12em;
		font-size: var(--type-display);
	}
	footer {
		margin-top: 3rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--line);
		font-size: var(--type-subhead);
	}
	footer p + p {
		margin-top: 0.6rem;
	}
</style>
