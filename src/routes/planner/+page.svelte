<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { isApp } from '#lib/app.ts';
	import { CLEAR_NIGHTS_SOURCE, loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import type { HourWeather } from '#lib/core/contracts.ts';
	import { roundPoint } from '#lib/core/location.ts';
	import { addDays, nightOf } from '#lib/core/night.ts';
	import { levelRange, levelWords } from '#lib/map/darkness.ts';
	import { darknessWord } from '#lib/planner/words.ts';
	import { tonight } from '#lib/sky/engine.ts';
	import { loadSpot, type Spot, type SpotWorld } from '#lib/spot/load.ts';
	import { FORECAST_DAYS, landToward, momentsWithin, nightReport, stayWindow, type NightReport, type Stay } from '#lib/spot/report.ts';
	import { growthWords, loadBestSpots, spotLevel, spotsNear, type BestSpot } from '#lib/spot/spots.ts';
	import { cautionText } from '#lib/spot/where.ts';
	import { clock, compass, fullDate, weekday } from '#lib/tonight/words.ts';
	import BigAnswer from '#lib/ui/BigAnswer.svelte';
	import Header from '#lib/ui/Header.svelte';
	import HorizonStrip from '#lib/ui/HorizonStrip.svelte';
	import NightTimeline from '#lib/ui/NightTimeline.svelte';
	import SpotSearch from '#lib/ui/SpotSearch.svelte';
	import StarMeter from '#lib/ui/StarMeter.svelte';
	import { createWeatherProvider } from '#lib/weather/client.ts';
	import { createPhoneWeatherProvider } from '#lib/weather/on-phone.ts';

	// The Planner: any spot in the six states, on any night. Cosmos judges the sky there from its maps and models, and
	// says first and loudest that nobody has checked the place itself. Everything is worked out on this device; the
	// weather service is asked only for the spot's 10 km square.

	const weatherProvider = isApp ? createPhoneWeatherProvider() : createWeatherProvider();
	const CENTRE = { lat: 15.9, lon: 77.5 };

	let spot = $state.raw<Spot | null>(null);
	let date = $state('');
	let stay = $state<Stay>({ fromSunset: false, untilSunrise: false });
	let now = $state(new Date());
	let world = $state.raw<SpotWorld | null>(null);
	let weather = $state.raw<{ hours: HourWeather[]; asOf: string } | null>(null);
	let weatherNote = $state('');
	let clearNights = $state.raw<ClearNights | null>(null);
	let best = $state.raw<BestSpot[]>([]);
	let loading = $state(false);
	let failed = $state('');

	const today = $derived(tonight(spot?.at ?? CENTRE, now).date);
	const chosenDate = $derived(date || today);
	const report = $derived.by<NightReport | null>(() => {
		if (!spot || !world) return null;
		return nightReport({
			at: spot.at,
			date: chosenDate,
			now,
			darkness: world.darkness,
			horizon: world.horizon,
			forecast: weather,
			clearNights,
			aboveGround: world.aboveGround
		});
	});
	const window = $derived(report ? stayWindow(report, stay) : null);
	const moments = $derived(report ? momentsWithin(report, stay) : []);
	const nearby = $derived(spot ? spotsNear(best, spot.at) : []);
	const outside = $derived(!!world && !world.state);
	const nightName = $derived(chosenDate === today ? 'tonight' : chosenDate === addDays(today, 1) ? 'tomorrow night' : `on ${fullDate(chosenDate)}`);

	const dateChoices = $derived.by(() => {
		const choices = [
			{ date: today, label: 'Tonight' },
			{ date: addDays(today, 1), label: 'Tomorrow' }
		];
		for (let i = 2; i < 8; i++) {
			const d = addDays(today, i);
			if (new Date(`${d}T12:00:00Z`).getUTCDay() === 6) choices.push({ date: d, label: weekday(d) });
		}
		return choices;
	});

	onMount(() => {
		const timer = setInterval(() => (now = new Date()), 60_000);
		void loadClearNights().then((found) => (clearNights = found));
		void loadBestSpots()
			.then((found) => (best = found.spots))
			.catch(() => (best = []));
		readHash();
		return () => clearInterval(timer);
	});

	// The choices live in the address after "#", so a saved or shared link keeps them. Browsers never send it to the host.
	function readHash() {
		const parts = new URLSearchParams(location.hash.replace(/^#/, ''));
		const [lat, lon] = (parts.get('at') ?? '').split(',').map(Number);
		if (Number.isFinite(lat) && Number.isFinite(lon) && parts.get('name')) {
			const height = Number(parts.get('h'));
			choose({
				name: parts.get('name')!,
				alsoCalled: parts.get('also'),
				kind: parts.get('kind'),
				at: { lat: lat!, lon: lon! },
				heightM: Number.isFinite(height) && height > 0 ? height : null,
				district: parts.get('district'),
				state: parts.get('state')
			});
		}
		const wanted = parts.get('date');
		if (wanted && /^\d{4}-\d{2}-\d{2}$/.test(wanted)) date = wanted;
		stay = { fromSunset: parts.get('sunset') === '1', untilSunrise: parts.get('sunrise') === '1' };
	}
	const hash = $derived.by(() => {
		if (!spot) return '';
		const parts = new URLSearchParams();
		parts.set('at', `${spot.at.lat.toFixed(4)},${spot.at.lon.toFixed(4)}`);
		parts.set('name', spot.name);
		if (spot.alsoCalled) parts.set('also', spot.alsoCalled);
		if (spot.kind) parts.set('kind', spot.kind);
		if (spot.heightM) parts.set('h', String(spot.heightM));
		if (spot.district) parts.set('district', spot.district);
		if (spot.state) parts.set('state', spot.state);
		if (date) parts.set('date', date);
		if (stay.fromSunset) parts.set('sunset', '1');
		if (stay.untilSunrise) parts.set('sunrise', '1');
		return parts.toString();
	});
	$effect(() => {
		const next = hash ? `#${hash}` : '';
		untrack(() => {
			if (next && location.hash !== next) void goto(next, { replace: true, shallow: true, state: {} });
		});
	});

	let asked = 0;
	async function choose(chosen: Spot) {
		const ask = ++asked;
		spot = chosen;
		world = null;
		weather = null;
		weatherNote = '';
		failed = '';
		loading = true;
		try {
			const [found, forecast] = await Promise.all([loadSpot(chosen), weatherProvider.forecast(roundPoint(chosen.at))]);
			if (ask !== asked) return;
			world = found;
			if (forecast.ok) weather = { hours: forecast.data, asOf: forecast.provenance.asOf ?? new Date().toISOString() };
			else weatherNote = forecast.reason === 'offline' ? 'You are offline, so there is no forecast.' : '';
		} catch {
			if (ask === asked) failed = 'This spot’s maps did not load. Check your connection and try again.';
		} finally {
			if (ask === asked) loading = false;
		}
		scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
	}

	const range = (from: Date, until: Date) => `${clock(from)} to ${clock(until)}`;
	/** A name only in a script other than Latin is shown by its Latin one, when the map gives one. */
	const shownName = (place: BestSpot) => (/[a-z]/i.test(place.name) ? place.name : (place.others.split('|').find((n) => /[a-z]/i.test(n)) ?? place.name));
	const whereAndWhen = (thing: NightReport['things'][number]) => `About ${clock(thing.time)}, in the ${compass(thing.azimuth)}.`;
	const kindWords = (s: Spot) =>
		[s.kind ? `${s.kind[0]!.toUpperCase()}${s.kind.slice(1)}${s.heightM ? `, ${s.heightM.toLocaleString('en-IN')} m` : ''}` : 'Coordinates', [s.district, s.state].filter(Boolean).join(', ')]
			.filter(Boolean)
			.join('. ');
	const horizonWords = (r: NightReport, w: SpotWorld) => {
		const h = w.horizon!;
		const south = Math.max(...h.degrees.slice(120, 241));
		const lines = [
			h.highest.degrees <= 2
				? 'Open almost all round: the land stands no higher than 2° anywhere.'
				: `The land stands highest in the ${compass(h.highest.toward)}, ${h.highest.degrees.toFixed(0)}° up, ${h.highest.km.toLocaleString('en-IN')} km away.`,
			south <= 3 ? 'Open to the south, where the Milky Way’s centre rides.' : `Toward the south the land rises to ${south.toFixed(0)}°, hiding the lowest stars there.`
		];
		if (r.sunset?.overLand && Math.abs(r.sunset.overLand.getTime() - r.sunset.time.getTime()) >= 2 * 60_000) {
			const later = r.sunset.overLand > r.sunset.time;
			lines.push(`From here the Sun drops out of sight about ${clock(r.sunset.overLand)}, ${later ? 'later than' : 'before'} the ${clock(r.sunset.time)} sunset on flat ground${later ? ': the spot stands above the land around it' : ''}.`);
		}
		if (r.sunrise?.overLand && Math.abs(r.sunrise.overLand.getTime() - r.sunrise.time.getTime()) >= 2 * 60_000) {
			lines.push(`In the morning it first shows about ${clock(r.sunrise.overLand)}, against ${clock(r.sunrise.time)} on flat ground.`);
		}
		return lines;
	};
	const marks = (r: NightReport) => [
		...(r.sunset ? [{ azimuth: r.sunset.azimuth, label: 'Sunset', kind: 'sun' as const }] : []),
		...(r.sunrise ? [{ azimuth: r.sunrise.azimuth, label: 'Sunrise', kind: 'sun' as const }] : []),
		...(r.core ? [{ azimuth: r.core.toward, label: 'Milky Way', kind: 'core' as const }] : [])
	];
	const sunLine = (r: NightReport, which: 'sunset' | 'sunrise') => {
		const view = r[which]!;
		const sky = view.cloudPct !== null ? `Forecast ${Math.round(view.cloudPct)}% cloud.` : view.clearPct !== null ? `About ${Math.round(view.clearPct / 10)} in 10 such evenings are clear here.` : '';
		const land = view.landDegrees !== null && view.landDegrees >= 1 ? ` Land about ${view.landDegrees.toFixed(0)}° high stands that way.` : '';
		const flat = view.overLand && Math.abs(view.overLand.getTime() - view.time.getTime()) >= 2 * 60_000 ? ` ${clock(view.time)} on flat ground.` : '';
		return `${which === 'sunset' ? 'Sets' : 'Rises'} in the ${compass(view.azimuth)}.${flat}${land} ${sky}`.trim();
	};
</script>

<svelte:head>
	<title>Planner: how the night will be at any spot | Cosmos</title>
	<meta name="description" content="Name a hill, a village or coordinates in six southern and western states: Cosmos works out the night there, from sunset to sunrise." />
</svelte:head>

<Header />
<main class="page">
	{#if !spot}
		<BigAnswer ask="How will the night be?" answer="Pick a spot." largest={160}>
			<p class="lead">Name the hill, village or viewpoint you are planning, or paste coordinates. Cosmos works out the night there, from sunset to sunrise.</p>
		</BigAnswer>
		<SpotSearch onchoose={choose} />
	{:else}
		<header class="spot">
			<p class="where">
				<strong>{spot.name}</strong>{#if spot.alsoCalled}, also called {spot.alsoCalled}{/if}
			</p>
			<p class="quiet">{kindWords(spot)}</p>
			<button type="button" class="text-button" onclick={() => ((spot = null), (world = null), goto('#', { replace: true, shallow: true, state: {} }))}>Choose another spot</button>
		</header>

		<div class="dates" role="group" aria-label="Which night">
			{#each dateChoices as choice (choice.date)}
				<button type="button" class="chip" aria-pressed={chosenDate === choice.date} onclick={() => (date = choice.date === today ? '' : choice.date)}>{choice.label}</button>
			{/each}
			<label class="chip pick">
				<span>Another night</span>
				<input type="date" min={today} max={addDays(today, 365)} value={chosenDate} onchange={(event) => (date = event.currentTarget.value || '')} />
			</label>
		</div>

		{#if loading}
			<p class="quiet" role="status">Working out the night…</p>
		{:else if failed}
			<p class="quiet" role="status">{failed}</p>
		{:else if report && world}
			<BigAnswer ask="How will it be {nightName}?" answer={report.verdict.answer} tone={report.verdict.tone} largest={150}>
				<p class="lead">{report.verdict.line}</p>
				{#if report.forecastFrom}<p class="quiet">The forecast reaches {FORECAST_DAYS} days ahead. Look again from {fullDate(report.forecastFrom)}.</p>{/if}
				{#if weatherNote && !report.forecastFrom}<p class="quiet">{weatherNote}</p>{/if}
			</BigAnswer>

			<aside class="asterisk" aria-labelledby="unchecked">
				<span class="mark" aria-hidden="true">✱</span>
				<div>
					<h2 id="unchecked">Nobody has checked this spot</h2>
					<p>Cosmos judges the sky here from maps. It does not know if the place is open at night, safe or legal to be at, or how to reach it. Not confirmed.</p>
					<p>Many hills and forts close at sunset or need a permit. Ask the Forest Department, the owner or local police first.</p>
					{#each world.cautions as caution (caution.kind + caution.name)}<p class="caution">{cautionText(caution)}</p>{/each}
					{#if outside}<p class="caution">This spot is outside the six states Cosmos maps, so its darkness, land and restricted areas are not known.</p>{/if}
				</div>
			</aside>

			<section aria-labelledby="best">
				<h2 id="best">The best time to look up</h2>
				{#if report.best}
					<p class="hours display">{range(report.best.from, report.best.until)}</p>
					{#if report.best.stars}
						<StarMeter range={report.best.stars} known large />
					{:else}
						<p class="quiet">How dark the sky is here is not known, so the stars are not counted.</p>
					{/if}
					<ul class="why">
						{#each report.best.why as line (line)}<li>{line}</li>{/each}
					</ul>
				{:else if report.over}
					<p class="quiet">This night is over.</p>
				{:else if report.noWindow === 'cloud'}
					<p class="lead">No clear dark stretch: the forecast has cloud or rain through the dark hours.</p>
					<p class="quiet">Try another night, or look again nearer the time: forecasts change.</p>
				{:else if report.noWindow === 'glow'}
					<p class="lead">No dark stretch: light from towns washes out nearly all the stars here.</p>
					<p class="quiet">The Moon and the planets are still worth a look. For the faint stars, try a spot farther from towns.</p>
				{:else}
					<p class="lead">No long dark stretch: the Moon is up for nearly all the dark hours.</p>
					<p class="quiet">The Moon and the planets are still worth a look. For the faint stars, try a night nearer the new Moon.</p>
				{/if}
			</section>

			<section aria-labelledby="night">
				<h2 id="night">The night, hour by hour</h2>
				<p class="quiet small">{#if window}Showing {range(window.from, window.until)}.{/if} Will you be there for sunset, or stay for sunrise?</p>
				<div class="stay" role="group" aria-label="How long you will stay">
					<button type="button" class="chip" aria-pressed={stay.fromSunset} onclick={() => (stay = { ...stay, fromSunset: !stay.fromSunset })}>From sunset</button>
					<button type="button" class="chip" aria-pressed={stay.untilSunrise} onclick={() => (stay = { ...stay, untilSunrise: !stay.untilSunrise })}>Until sunrise</button>
				</div>
				{#if stay.fromSunset || stay.untilSunrise}
					<div class="suns" role="group" aria-label="Sunset and sunrise">
						{#if stay.fromSunset && report.sunset}
							<div class="sun">
								<h3>Sunset{report.sunset.overLand ? ' from here' : ''}</h3>
								<p class="sun-time">{clock(report.sunset.overLand ?? report.sunset.time)}</p>
								<p class="quiet">{sunLine(report, 'sunset')}</p>
							</div>
						{/if}
						{#if stay.untilSunrise && report.sunrise}
							<div class="sun">
								<h3>Sunrise{report.sunrise.overLand ? ' from here' : ''}</h3>
								<p class="sun-time">{clock(report.sunrise.overLand ?? report.sunrise.time)}</p>
								<p class="quiet">{sunLine(report, 'sunrise')}</p>
							</div>
						{/if}
					</div>
				{/if}
				{#if window}<NightTimeline {report} {window} {moments} />{/if}
			</section>

			<div class="folds">
				<details class="fold">
					<summary>How dark it is here</summary>
					<div class="inside">
						{#if report.level}
							<p>{darknessWord[report.level]} here, by the more cautious of two models of town light{world.darkness ? ` (${levelWords(levelRange(world.darkness))})` : ''}.</p>
						{:else}
							<p>How dark the sky is here is not known.</p>
						{/if}
						{#if (world.darkness?.change?.ratio ?? 1) >= 1.5}
							<p>Town light here is about {growthWords(world.darkness!.change!.ratio!)} what it was in 2014, and that is counted.</p>
						{/if}
						{#if report.best?.stars}
							<p class="quiet">The stars are counted at the darkest moment, about {clock(report.best.peak)}, with the Moon and the {report.samples.find((s) => s.time.getTime() === report.best!.peak.getTime())?.air.source === 'forecast' ? 'forecast' : 'usual'} haze.</p>
						{/if}
					</div>
				</details>
				{#if world.horizon}
					<details class="fold">
						<summary>The land around</summary>
						<div class="inside">
							<HorizonStrip horizon={world.horizon} marks={marks(report)} />
							<ul class="why">
								{#each horizonWords(report, world) as line (line)}<li>{line}</li>{/each}
							</ul>
							<p class="quiet small">
								{#if world.horizon.rough}
									A rough horizon, worked out on this device from heights about 460 m apart, each the highest point around it, so hills may look a little higher than they are. Land within about 700 m, and trees and buildings at the spot, are not counted.
								{:else}
									Worked out from heights 30 m apart, from the highest ground near the map’s point. Trees and buildings at the spot are not counted.
								{/if}
								Heights {world.heights.notice}.
							</p>
						</div>
					</details>
				{/if}
				{#if report.core}
					<details class="fold">
						<summary>The Milky Way’s heart</summary>
						<div class="inside">
							<p>Clear of the land from {range(report.core.from, report.core.until)}, highest in the {compass(report.core.toward)}, {report.core.highest.toFixed(0)}° up{landToward(world.horizon, report.core.toward) >= 1 ? `, above land ${landToward(world.horizon, report.core.toward).toFixed(0)}° high` : ''}.</p>
						</div>
					</details>
				{:else if report.nextCore}
					<details class="fold">
						<summary>The Milky Way’s heart</summary>
						<div class="inside">
							<p>Its bright centre is not up in the dark hours this night. The next good night for it here is {fullDate(report.nextCore.date)}, from {range(report.nextCore.from, report.nextCore.until)}.</p>
						</div>
					</details>
				{/if}
				{#if report.things.length}
					<details class="fold">
						<summary>What to look for</summary>
						<div class="inside">
							<ul class="things">
								{#each report.things as thing (thing.id)}
									<li>
										<strong>{thing.name}</strong>
										<span class="quiet">{whereAndWhen(thing)}</span>
										<p>{thing.find}</p>
									</li>
								{/each}
							</ul>
						</div>
					</details>
				{/if}
			</div>

			{#if nearby.length}
				<section aria-labelledby="nearby">
					<h2 id="nearby">Other dark spots nearby</h2>
					<p class="trust">Not checked: chosen from maps by Cosmos</p>
					<ul class="nearby">
						{#each nearby as place (`${place.lat},${place.lon}`)}
							<li>
								<button
									type="button"
									onclick={() =>
										choose({ name: shownName(place), alsoCalled: shownName(place) === place.name ? place.others.split('|')[0] || null : place.name, kind: place.kind, at: { lat: place.lat, lon: place.lon }, heightM: place.heightM, district: place.district, state: place.state })}
								>
									<strong>{shownName(place)}</strong>
									<span class="quiet">{place.km.toFixed(0)} km away, in {place.district}. {darknessWord[spotLevel(place)]}.</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<details class="fold sources">
				<summary>Where this comes from</summary>
				<div class="inside">
					<p class="quiet small">
						Places and restricted land from OpenStreetMap (© OpenStreetMap contributors, ODbL). Darkness from two models of town light, the ends of each range: the 2025 sky glow, the World Atlas of Artificial Night Sky Brightness (Falchi and others, CC BY-NC 4.0) modelled from 2014 satellite data and raised by the growth of NASA’s Black Marble satellite light to 2025; and Hotham’s rule (Hotham 2026, CC BY 4.0) run by Cosmos on the same 2025 light. Satellites miss much of the light of white LEDs, so the sky may be brighter still. Typical haze from NASA’s VIIRS Deep Blue maps.
						{#if report.basis === 'forecast'}Cloud and haze forecast by Open-Meteo.{:else}How often the sky is clear from {CLEAR_NIGHTS_SOURCE.name}, 2021 to 2025: the usual weather, not a forecast.{/if}
						Heights: {world.heights.disclaimer}.
					</p>
				</div>
			</details>
		{/if}

		<section aria-label="Search again" class="again">
			<SpotSearch onchoose={choose} />
		</section>
	{/if}
</main>

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		max-width: 44rem;
	}
	.lead {
		max-width: 34rem;
		font-size: var(--type-title-3);
	}
	.small {
		font-size: var(--type-footnote);
	}
	.spot {
		display: grid;
		gap: 0.2rem;
		justify-items: start;
	}
	.where {
		font-size: var(--type-title-3);
	}
	.where strong {
		font-weight: 700;
	}
	.dates,
	.stay {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 2.5rem;
		padding: 0 1rem;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--raised);
		color: var(--text);
		font-size: var(--type-subhead);
	}
	.chip[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--accent-ink);
	}
	.chip.pick {
		position: relative;
		cursor: pointer;
	}
	.chip.pick input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.asterisk {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		padding: var(--space-5);
		border: 1.5px dashed var(--sodium);
		border-radius: var(--radius-l);
		background: color-mix(in srgb, var(--sodium) 6%, transparent);
	}
	.asterisk .mark {
		color: var(--sodium);
		font: 700 clamp(4.5rem, 3rem + 8vw, 7rem) / 0.8 var(--display);
	}
	/* The mark stands beside the heading; the words under it take the card's whole width. */
	.asterisk > div {
		display: contents;
	}
	.asterisk p {
		grid-column: 1 / -1;
	}
	.asterisk h2 {
		margin: 0;
		color: var(--sodium);
		font-size: var(--type-title-2);
	}
	.caution {
		color: var(--sodium);
		font-weight: 600;
	}
	section h2 {
		margin-bottom: var(--space-3);
	}
	.hours {
		font-size: clamp(2rem, 1.4rem + 3.5vw, 3.25rem);
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.02em;
		margin-bottom: var(--space-3);
	}
	.why {
		display: grid;
		gap: var(--space-2);
		margin: var(--space-4) 0 0;
		padding-left: 1.1rem;
	}
	.why li::marker {
		color: var(--cyan);
	}
	.stay {
		margin-bottom: var(--space-2);
	}
	.suns {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: var(--space-4);
	}
	.sun {
		padding: var(--space-4) var(--space-5);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	.sun-time {
		margin: var(--space-1) 0 var(--space-2);
		color: var(--sodium);
		font-size: var(--type-title-1);
		font-weight: 700;
	}
	.things,
	.nearby {
		display: grid;
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.things li {
		display: grid;
		gap: 0.2rem;
		padding: var(--space-3) 0;
		border-top: 1px solid var(--line-soft);
	}
	.things p {
		font-size: var(--type-subhead);
	}
	.nearby {
		margin-top: var(--space-3);
	}
	.nearby button {
		display: grid;
		gap: 0.25rem;
		width: 100%;
		padding: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
		text-align: left;
	}
	.nearby button:hover {
		background: var(--elevated);
	}
	.nearby span {
		font-size: var(--type-subhead);
	}
	.again {
		padding-top: var(--space-5);
		border-top: 1px solid var(--line);
	}
</style>
