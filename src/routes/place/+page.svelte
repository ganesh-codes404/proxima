<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { isApp } from '#lib/app.ts';
	import { CLEAR_NIGHTS_SOURCE, loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import type { HourWeather } from '#lib/core/contracts.ts';
	import { roundPoint } from '#lib/core/location.ts';
	import { addDays } from '#lib/core/night.ts';
	import { sawPlace } from '#lib/keep/store.svelte.ts';
	import { levelRange, levelWords } from '#lib/map/darkness.ts';
	import { bortleOf, kmFrom, loadPhotos, placeHref, placeLine, seeSentence, seeWords, spotHref, type Photos } from '#lib/places/catalogue.ts';
	import { dateFromHash, placeFromHash, type Named } from '#lib/places/resolve.ts';
	import { onAppleDevice, trafficLinks } from '#lib/plan/traffic.ts';
	import { darknessLevel, darknessMoment } from '#lib/planner/darkness.ts';
	import { night as nightAt, tonight } from '#lib/sky/engine.ts';
	import { comfortsKey, campWords, listingName, loadComforts, osmLink, type Comforts } from '#lib/places/comforts.ts';
	import { loadSpot, type SpotWorld } from '#lib/spot/load.ts';
	import { FORECAST_DAYS, landToward, momentsWithin, nightReport, stayWindow, type NightReport } from '#lib/spot/report.ts';
	import { growthWords, loadBestSpots, spotLevel, spotsNear, type BestSpot } from '#lib/spot/spots.ts';
	import { cautionText } from '#lib/spot/where.ts';
	import { clock, compass, fullDate, weekday } from '#lib/tonight/words.ts';
	import { bestWindow, chanceFor } from '#lib/tonight/chances.ts';
	import ClearChance from '#lib/ui/ClearChance.svelte';
	import HorizonStrip from '#lib/ui/HorizonStrip.svelte';
	import NightTimeline from '#lib/ui/NightTimeline.svelte';
	import { place as here } from '#lib/ui/place.svelte.ts';
	import SaveButton from '#lib/ui/SaveButton.svelte';
	import StarMeter from '#lib/ui/StarMeter.svelte';
	import { createOutlookProvider, createWeatherProvider, type NightOdds } from '#lib/weather/client.ts';
	import { createPhoneOutlookProvider, createPhoneWeatherProvider } from '#lib/weather/on-phone.ts';
	import { inTen } from '#lib/weather/odds.ts';

	// A place's own page: what it looks like, how dark it is in words, how the chosen night will be, how to get there,
	// and a plan. Its first fact, never folded, is that nobody has checked it. All of it is worked out on this device
	// from Cosmos's maps and models; only the forecast for the place's 10 km square is asked for.

	const weatherProvider = isApp ? createPhoneWeatherProvider() : createWeatherProvider();
	const outlookProvider = isApp ? createPhoneOutlookProvider() : createOutlookProvider();

	let named = $state.raw<Named | null>(null);
	let notFound = $state(false);
	let date = $state('');
	let world = $state.raw<SpotWorld | null>(null);
	let weather = $state.raw<{ hours: HourWeather[]; asOf: string } | null>(null);
	let weatherNote = $state('');
	let clearNights = $state.raw<ClearNights | null>(null);
	let photos = $state.raw<Photos | null>(null);
	let best = $state.raw<BestSpot[]>([]);
	let outlook = $state.raw<NightOdds[] | null>(null);
	let comforts = $state.raw<{ notChecked: string; here: Comforts | null } | null>(null);
	let loading = $state(true);
	let failed = $state('');
	let onApple = $state(false);
	let shown = $state(0); // which photo is large

	const spot = $derived(named?.spot ?? null);
	const listed = $derived(named?.place ?? null);
	const now = $derived(here.now ?? new Date());
	const today = $derived(spot ? tonight(spot.at, now).date : '');
	const chosenDate = $derived(date || today);

	let asked = 0;
	let openKey = '';
	const keyOf = (hash: string) => {
		const parts = new URLSearchParams(hash.replace(/^#/, ''));
		return parts.get('id') ?? parts.get('at') ?? '';
	};
	async function open(hash: string, again = false) {
		// Only the night changed: keep the place, its maps and its forecast.
		if (!again && keyOf(hash) === openKey && named) {
			date = dateFromHash(hash) ?? '';
			return;
		}
		openKey = keyOf(hash);
		const ask = ++asked;
		loading = true;
		failed = '';
		world = null;
		weather = null;
		photos = null;
		shown = 0;
		const found = await placeFromHash(hash).catch(() => null);
		if (ask !== asked) return;
		named = found;
		notFound = !found;
		date = dateFromHash(hash) ?? '';
		if (!found) return void (loading = false);
		outlook = null;
		comforts = null;
		// The outlook reaches three months ahead; it is asked for after the forecast, and the page works without it.
		void outlookProvider.outlook(roundPoint(found.spot.at)).then((answer) => ask === asked && answer.ok && (outlook = answer.nights), () => {});
		if (found.place) {
			const key = comfortsKey(found.place);
			void loadComforts().then((file) => ask === asked && (comforts = { notChecked: file.notChecked, here: file.places[key] ?? null }), () => {});
		}
		if (found.id) {
			void loadPhotos().then((all) => ask === asked && (photos = all[found.id!] ?? null), () => {});
			sawPlace({ kind: 'place', id: found.id, name: found.spot.name, href: placeHref(found.id), line: found.place ? placeLine(found.place) : '', photo: null });
		} else {
			sawPlace({ kind: 'place', id: `spot:${found.spot.at.lat.toFixed(3)},${found.spot.at.lon.toFixed(3)}`, name: found.spot.name, href: spotHref(found.spot), line: [found.spot.district, found.spot.state].filter(Boolean).join(', '), photo: null });
		}
		try {
			const [loaded, forecast] = await Promise.all([loadSpot(found.spot), weatherProvider.forecast(roundPoint(found.spot.at))]);
			if (ask !== asked) return;
			world = loaded;
			if (forecast.ok) weather = { hours: forecast.data, asOf: forecast.provenance.asOf ?? new Date().toISOString() };
			else weatherNote = forecast.reason === 'offline' ? 'You are offline, so there is no forecast.' : 'The forecast is not available right now.';
		} catch {
			if (ask === asked) failed = 'This place’s maps did not load. Check your connection and try again.';
		} finally {
			if (ask === asked) loading = false;
		}
	}

	onMount(() => {
		onApple = isApp || onAppleDevice(navigator.userAgent);
		void loadClearNights().then((found) => (clearNights = found), () => {});
		void loadBestSpots().then((found) => (best = found.spots), () => {});
	});
	afterNavigate(() => void open(location.hash));

	// The chosen night lives in the address too, so a shared link opens on it.
	$effect(() => {
		const d = date;
		untrack(() => {
			if (!named) return;
			const parts = new URLSearchParams(location.hash.slice(1));
			if (d) parts.set('date', d);
			else parts.delete('date');
			const next = `#${parts}`;
			if (location.hash !== next) void goto(next, { replace: true, shallow: true, state: {} });
		});
	});

	const reportFor = (d: string): NightReport | null =>
		spot && world
			? nightReport({ at: spot.at, date: d, now, darkness: world.darkness, horizon: world.horizon, forecast: weather, clearNights, aboveGround: world.aboveGround })
			: null;
	const report = $derived(reportFor(chosenDate));
	const stay = { fromSunset: false, untilSunrise: false };
	const window = $derived(report ? stayWindow(report, stay) : null);
	const moments = $derived(report ? momentsWithin(report, stay) : []);
	/** The next two weeks, each night in a word, so the best one stands out. */
	const fortnight = $derived(today && world ? Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((d) => ({ date: d, report: reportFor(d) })) : []);

	const dateChoices = $derived.by(() => {
		if (!today) return [];
		const saturday = Array.from({ length: 7 }, (_, i) => addDays(today, i)).find((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 6)!;
		return [
			{ date: today, label: 'Tonight' },
			{ date: addDays(today, 1), label: 'Tomorrow' },
			...(saturday !== today && saturday !== addDays(today, 1) ? [{ date: saturday, label: 'This weekend' }] : [])
		];
	});

	const level = $derived(listed?.level ?? (world?.darkness ? darknessLevel(darknessMoment(world.darkness, null).moonless.low) : null));
	const moonless = $derived(world?.darkness ? darknessMoment(world.darkness, null).moonless : null);
	const km = $derived(spot ? kmFrom({ at: spot.at }, here.city.at) : null);
	const links = $derived(spot ? trafficLinks(spot.at, 'car', onApple) : null);
	const nearby = $derived(spot ? spotsNear(best, spot.at, 120, 4) : []);
	/** The chance of a clear sky on the chosen night: the four models up to a week ahead, else the usual odds for the date. */
	const chance = $derived.by(() => {
		if (!spot || !today) return null;
		const ask = (window: 'evening' | 'beforeDawn') => chanceFor({ hours: weather?.hours ?? [], outlook, file: clearNights, at: spot.at, date: chosenDate, today, window });
		return bestWindow(ask('evening'), ask('beforeDawn'));
	});
	const bortle = $derived(world?.darkness ? bortleOf(world.darkness) : null);
	const photo = $derived(photos?.photos[shown] ?? null);
	const nightName = $derived(chosenDate === today ? 'tonight' : chosenDate === addDays(today, 1) ? 'tomorrow night' : `on ${weekday(chosenDate)}, ${fullDate(chosenDate).split(', ').slice(1).join(', ') || fullDate(chosenDate)}`);
	/**
	 * The best nights of the next three months: little or no Moon, and the likeliest to be clear. The chance is the
	 * forecast's up to a week ahead, then the outlook's, then how often that date is clear; each says which.
	 */
	const ahead = $derived.by(() => {
		if (!spot || !today || !clearNights) return [];
		const nights = Array.from({ length: 92 }, (_, i) => addDays(today, i)).map((d) => {
			const moon = nightAt(spot.at, d).moonLit;
			const ask = (window: 'evening' | 'beforeDawn') => chanceFor({ hours: weather?.hours ?? [], outlook, file: clearNights, at: spot.at, date: d, today, window });
			return { date: d, moon, chance: bestWindow(ask('evening'), ask('beforeDawn')) };
		});
		return nights
			.filter(({ moon, chance }) => moon <= 0.35 && chance)
			.toSorted((a, b) => b.chance!.pct - a.chance!.pct || a.moon - b.moon)
			.slice(0, 6)
			.toSorted((a, b) => a.date.localeCompare(b.date));
	});
	const moonWords = (lit: number) => (lit < 0.08 ? 'No Moon to speak of' : lit < 0.2 ? 'A thin Moon' : 'A small Moon');
	const basisWords = (basis: string) => (basis === 'forecast' ? 'forecast' : basis === 'ensemble' ? 'two-week forecast' : 'usually');
	function pickNight(d: string) {
		date = d === today ? '' : d;
		document.getElementById('night-heading')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
	}
	const range = (from: Date, until: Date) => `${clock(from)} to ${clock(until)}`;
	const kmWords = (value: number) => (value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString('en-IN'));
	const roadWords = $derived.by(() => {
		if (!listed) return null;
		if (listed.kind === 'area') return 'Trips from the city end on the road nearest the middle of this area.';
		if (listed.pavedKm !== null && listed.pavedKm <= 0.5) return 'The map shows a proper road right by it.';
		if (listed.roadKm !== null && listed.roadKm <= 0.3) return 'The map shows a track right by it, but the nearest proper road is further.';
		if (listed.roadKm !== null) return `The map’s nearest road or track is ${listed.roadKm.toLocaleString('en-IN', { maximumFractionDigits: 1 })} km away in a straight line: expect a walk.`;
		return null;
	});
	const shownName = (p: BestSpot) => (/[a-z]/i.test(p.name) ? p.name : (p.others.split('|').find((n) => /[a-z]/i.test(n)) ?? p.name));
	const planHref = $derived(
		named ? `/plans/new#${named.id ? `id=${encodeURIComponent(named.id)}` : spotHref(named.spot).split('#')[1]}${chosenDate ? `&date=${chosenDate}` : ''}` : '/plans/new'
	);
	const saveItem = $derived(
		named
			? named.id
				? { kind: 'place' as const, id: named.id, name: named.spot.name, href: placeHref(named.id), line: listed ? placeLine(listed) : '', photo: photos?.card ?? null }
				: { kind: 'place' as const, id: `spot:${named.spot.at.lat.toFixed(3)},${named.spot.at.lon.toFixed(3)}`, name: named.spot.name, href: spotHref(named.spot), line: [named.spot.district, named.spot.state].filter(Boolean).join(', '), photo: null }
			: null
	);
	const marks = (r: NightReport) => [
		...(r.sunset ? [{ azimuth: r.sunset.azimuth, label: 'Sunset', kind: 'sun' as const }] : []),
		...(r.sunrise ? [{ azimuth: r.sunrise.azimuth, label: 'Sunrise', kind: 'sun' as const }] : []),
		...(r.core ? [{ azimuth: r.core.toward, label: 'Milky Way', kind: 'core' as const }] : [])
	];
	const lineOf = $derived(spot ? (listed ? placeLine(listed) : [spot.kind ? spot.kind[0]!.toUpperCase() + spot.kind.slice(1) : 'Coordinates', [spot.district, spot.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')) : '');
</script>

<svelte:head>
	<title>{spot ? `${spot.name} | Cosmos` : 'A place | Cosmos'}</title>
	<meta name="description" content="How dark the sky is, how the night will be, and how to plan a visit." />
</svelte:head>

{#if notFound}
	<main class="page narrow missing">
		<h1>Cosmos does not know this place</h1>
		<p class="lede">The link may be old. Search for it by name, or explore the dark places Cosmos found.</p>
		<a class="btn" href="/explore">Explore places</a>
	</main>
{:else if spot}
	<article>
		<header class={['hero', 'stays-dark', { bare: !photo }]}>
			{#if photo}
				{#key photo.file}<img src={photo.file} alt="A photograph taken {photo.km < 1 ? 'at' : `${kmWords(photo.km)} km from`} {spot.name}" />{/key}
			{/if}
			<div class="hero-words">
				<h1>{spot.name}</h1>
				{#if spot.alsoCalled}<p class="also">Also called {spot.alsoCalled}</p>{/if}
				<p class="line">{lineOf}</p>
			</div>
		</header>

		{#if photos && photos.photos.length}
			<div class="gallery-row page">
				{#if photos.photos.length > 1}
					<div class="thumbs" role="group" aria-label="Photos">
						{#each photos.photos as p, i (p.file)}
							<button type="button" aria-pressed={shown === i} aria-label="Photo {i + 1} of {photos.photos.length}" onclick={() => (shown = i)}>
								<img src={p.file} alt="" loading="lazy" />
							</button>
						{/each}
					</div>
				{/if}
				{#if photo}
					<p class="credit">
						Photo by <a href={photo.page}>{photo.author}</a>, {photo.licence}, on Wikimedia Commons{photo.year ? `, ${photo.year}` : ''}. Taken {photo.km < 0.5 ? 'here' : `about ${kmWords(photo.km)} km away`}, by someone who has been near this place.
					</p>
				{/if}
			</div>
		{/if}

		<div class="page layout">
			<div class="main">
				<!-- What Cosmos cannot vouch for comes first, and never folds away. -->
				<aside class="unchecked" aria-labelledby="unchecked-heading">
					<h2 id="unchecked-heading">Nobody has checked this place</h2>
					<p>Cosmos judges the sky here from maps and satellite data. It does not know if the place is open at night, safe or legal to be at, or how to reach it. Many hills and forts close at sunset or need a permit: ask the Forest Department, the owner or local police first.</p>
					{#each listed?.cautions ?? [] as caution (caution)}<p class="caution">{caution}.</p>{/each}
					{#each world?.cautions ?? [] as caution (caution.kind + caution.name)}<p class="caution">{cautionText(caution)}</p>{/each}
					{#if world && !world.state}<p class="caution">This spot is outside the six states Cosmos maps, so its darkness, land and restricted areas are not known.</p>{/if}
				</aside>

				<section class="facts-row" aria-label="At a glance">
					{#if km !== null}
						<div>
							<h3>Distance</h3>
							<p class="fact">{kmWords(km)} km</p>
							<p class="quiet">from {here.city.name}, in a straight line</p>
						</div>
					{/if}
					{#if level}
						<div>
							<h3>What you’ll see</h3>
							<p class="fact">{seeWords[level]}</p>
							<p class="quiet">on a moonless night</p>
						</div>
					{/if}
					{#if listed?.clearPct}
						<div>
							<h3>Clear nights</h3>
							<p class="fact">About {Math.round(listed.clearPct / 10)} in 10</p>
							<p class="quiet">through the year, usually</p>
						</div>
					{/if}
				</section>

				<section aria-labelledby="dark-heading">
					<h2 id="dark-heading">How dark is it?</h2>
					{#if loading && !world}
						<div class="loading-block" style:height="5rem" aria-hidden="true"></div>
					{:else if level}
						<p class="lead">{seeSentence[level]}</p>
						{#if moonless}<StarMeter range={[moonless.low, moonless.high]} known large />{/if}
						{#if (world?.darkness?.change?.ratio ?? listed?.darkness.change?.ratio ?? 1) >= 1.5}
							<p class="quiet">Town light around here has grown to about {growthWords((world?.darkness?.change?.ratio ?? listed?.darkness.change?.ratio)!)} what it was in 2014, by satellite. That is counted.</p>
						{/if}
					{:else}
						<p class="lead">How dark the sky is here is not known.</p>
					{/if}
				</section>

				<section aria-labelledby="night-heading" class="night">
					<div class="night-head">
						<h2 id="night-heading">Your night</h2>
						<div class="dates" role="group" aria-label="Which night">
							{#each dateChoices as choice (choice.date)}
								<button type="button" class="chip" aria-pressed={chosenDate === choice.date} onclick={() => (date = choice.date === today ? '' : choice.date)}>{choice.label}</button>
							{/each}
							<label class={['chip', 'pick', { chosen: !dateChoices.some((c) => c.date === chosenDate) }]}>
								<span>{dateChoices.some((c) => c.date === chosenDate) ? 'Another night' : fullDate(chosenDate)}</span>
								<input type="date" min={today} max={addDays(today, 365)} value={chosenDate} onchange={(event) => (date = event.currentTarget.value || '')} />
							</label>
						</div>
					</div>

					{#if loading}
						<div class="loading-block" style:height="9rem" aria-hidden="true"></div>
						<p class="unseen" role="status">Working out the night…</p>
					{:else if failed}
						<p role="alert">{failed}</p>
						<button type="button" class="btn quiet-btn" onclick={() => open(location.hash, true)}>Try again</button>
					{:else if report}
						<div class="verdict">
							<p class="answer tone-{report.verdict.tone}">{report.verdict.answer}</p>
							<p class="lead">{report.verdict.line}</p>
							{#if report.best}
								<p class="best">Best {nightName}: <strong class="tabular">{range(report.best.from, report.best.until)}</strong></p>
							{/if}
							{#if chance}<ClearChance {chance} />{/if}
							{#if report.forecastFrom}<p class="quiet">This night is beyond the {FORECAST_DAYS}-day forecast, so it uses the usual weather. Look again from {fullDate(report.forecastFrom)}.</p>{/if}
							{#if weatherNote && !report.forecastFrom}<p class="quiet">{weatherNote}</p>{/if}
						</div>

						{#if report.best}
							{#if report.best.why.length}<ul class="why">{#each report.best.why as line (line)}<li>{line}</li>{/each}</ul>{/if}
						{:else if report.noWindow === 'cloud'}
							<p>No clear dark stretch: the forecast has cloud or rain through the dark hours. Try another night below.</p>
						{:else if report.noWindow === 'glow'}
							<p>Light from towns washes out nearly all the stars here. The Moon and planets are still worth a look.</p>
						{:else if report.noWindow === 'moon'}
							<p>The Moon is up for nearly all the dark hours. Good for the Moon itself; for faint stars, try a night nearer the new Moon.</p>
						{/if}

						{#if window}
							<div class="timeline"><NightTimeline {report} {window} {moments} /></div>
						{/if}

						{#if report.things.length}
							<h3 class="sub">What you can see</h3>
							<ul class="things">
								{#each report.things.slice(0, 6) as thing (thing.id)}
									<li><strong>{thing.name}</strong><span class="quiet">About {clock(thing.time)}, in the {compass(thing.azimuth)}.</span><p>{thing.find}</p></li>
								{/each}
								{#if report.core}
									<li><strong>The Milky Way’s heart</strong><span class="quiet">{range(report.core.from, report.core.until)}, in the {compass(report.core.toward)}.</span><p>The brightest part of our galaxy, a glowing cloud of stars low over the land.</p></li>
								{/if}
							</ul>
						{/if}
					{/if}
				</section>

				{#if fortnight.length}
					<section aria-labelledby="fortnight-heading">
						<h2 id="fortnight-heading">The next two weeks</h2>
						<p class="quiet">The first {FORECAST_DAYS} nights use the forecast; later ones, the usual weather here. Choose a night to see it.</p>
						<ol class="fortnight">
							{#each fortnight as { date: d, report: r } (d)}
								<li>
									<button type="button" aria-pressed={chosenDate === d} class="tone-bg-{r?.verdict.tone ?? 'plain'}" onclick={() => (date = d === today ? '' : d)}>
										<span class="day">{d === today ? 'Tonight' : weekday(d, 'short')}</span>
										<span class="num">{Number(d.slice(8))}</span>
										<span class="word">{r ? (r.verdict.tone === 'yes' ? 'Good' : r.verdict.tone === 'maybe' ? 'Maybe' : r.verdict.tone === 'no' ? 'Poor' : '—') : '…'}</span>
									</button>
								</li>
							{/each}
						</ol>
					</section>
				{/if}

				{#if ahead.length}
					<section aria-labelledby="ahead-heading">
						<h2 id="ahead-heading">Best nights in the next three months</h2>
						<p class="quiet">Little or no Moon, and the likeliest to be clear. Beyond a week no forecast knows one night’s cloud, so most of these are how often that date is clear here.</p>
						<ol class="ahead">
							{#each ahead as { date: d, moon, chance: c } (d)}
								<li>
									<button type="button" aria-pressed={chosenDate === d} onclick={() => pickNight(d)}>
										<span class="when"><strong>{d === today ? 'Tonight' : weekday(d)}</strong>, {fullDate(d).split(', ').slice(1).join(', ') || fullDate(d)}</span>
										<span class="moon">{moonWords(moon)}</span>
										<span class="odds"><b>{inTen(c!.pct)}</b> clear, {basisWords(c!.basis)}</span>
									</button>
								</li>
							{/each}
						</ol>
					</section>
				{/if}

				<section aria-labelledby="getting-heading">
					<h2 id="getting-heading">Getting there</h2>
					{#if km !== null}<p class="lead">About {kmWords(km)} km from {here.city.name} in a straight line. Roads are longer: check the drive in your maps app.</p>{/if}
					{#if roadWords}<p>{roadWords}</p>{/if}
					{#if links}
						<p class="links">
							<a class="btn quiet-btn" href={links.google} target="_blank" rel="noreferrer">Directions in Google Maps</a>
							{#if links.apple}<a class="btn quiet-btn" href={links.apple} target="_blank" rel="noreferrer">Apple Maps</a>{/if}
						</p>
						<p class="quiet small">The link carries only this place, never where you start.</p>
					{/if}
					<details class="fold">
						<summary><span>Before you go, call ahead<small>Four questions worth asking</small></span></summary>
						<ul class="inside asks">
							<li>Can visitors be there after 9 pm, or only overnight guests?</li>
							<li>Is there an open area to look at the sky, and can lights near it be turned off?</li>
							<li>Is someone on site all night?</li>
							<li>What is the road like after dark, and is there phone signal?</li>
						</ul>
					</details>
				</section>

				{#if comforts?.here}
					{const here = $derived(comforts.here)}
					<section aria-labelledby="comforts-heading" class="comforts">
						<h2 id="comforts-heading">Food, a bed and camping</h2>
						<!-- Nobody has checked these, and the page says so before naming any of them. -->
						<p class="not-checked">{comforts.notChecked}</p>
						<div class="lists">
							<div>
								<h3>To eat</h3>
								{#if here.food.length}
									<ul>
										{#each here.food as listing (listing.osm)}
											<li><a href={osmLink(listing)} target="_blank" rel="noreferrer">{listingName(listing)}</a><span>{listing.kind}, about {listing.km.toLocaleString('en-IN', { maximumFractionDigits: 1 })} km away{listing.openingHours ? `. Open ${listing.openingHours}` : ''}</span></li>
										{/each}
									</ul>
								{:else}
									<p class="quiet">The map shows nowhere to eat within 20 km. Bring food and water.</p>
								{/if}
							</div>
							<div>
								<h3>To stay</h3>
								{#if here.sleep.length}
									<ul>
										{#each here.sleep as listing (listing.osm)}
											<li><a href={osmLink(listing)} target="_blank" rel="noreferrer">{listingName(listing)}</a><span>{listing.kind}, about {listing.km.toLocaleString('en-IN', { maximumFractionDigits: 1 })} km away</span></li>
										{/each}
									</ul>
								{:else}
									<p class="quiet">The map shows nowhere to stay within 40 km.</p>
								{/if}
							</div>
							{#if here.camp}
								<div>
									<h3>Camping</h3>
									<p class="camp"><strong>{campWords(here.camp.score)}</strong>, {here.camp.score.toLocaleString('en-IN', { maximumFractionDigits: 1 })} out of 10</p>
									<ul class="camp-why">{#each here.camp.words as line (line)}<li>{line}</li>{/each}</ul>
									<p class="quiet small">This judges the ground from maps, never whether camping is allowed.</p>
								</div>
							{/if}
						</div>
						<p class="quiet small">Places from OpenStreetMap (© OpenStreetMap contributors, ODbL); distances in a straight line.</p>
					</section>
				{/if}

				{#if world && report}
					<details class="fold curious">
						<summary><span>For the curious<small>Bortle class, sky brightness, the Moon, coordinates and the horizon</small></span></summary>
						<div class="inside">
							<dl class="facts">
								{#if bortle}<div><dt>Bortle class (estimated)</dt><dd class="tech">{bortle.bortle}</dd></div>{/if}
								{#if bortle}<div><dt>Sky brightness overhead</dt><dd class="tech">{bortle.magnitude.toFixed(2)} mag/arcsec²</dd></div>{/if}
								{#if world.darkness}<div><dt>Atlas level</dt><dd class="tech">{levelWords(levelRange(world.darkness))}</dd></div>{/if}
								{#if world.darkness}<div><dt>Town light, × natural sky</dt><dd class="tech">{world.darkness.timesNatural.toFixed(2)}</dd></div>{/if}
								<div><dt>Moon lit {nightName}</dt><dd class="tech">{Math.round(report.times.moonLit * 100)}%</dd></div>
								<div><dt>Moon rises / sets</dt><dd class="tech">{report.times.moonrise ? clock(report.times.moonrise) : '—'} / {report.times.moonset ? clock(report.times.moonset) : '—'}</dd></div>
								<div><dt>Astronomical darkness</dt><dd class="tech">{report.times.darkFrom && report.times.darkUntil ? range(report.times.darkFrom, report.times.darkUntil) : 'None'}</dd></div>
								{#if report.best}<div><dt>Darkest moment</dt><dd class="tech">{clock(report.best.peak)}</dd></div>{/if}
								{#if report.best?.stars}<div><dt>Share of a dark sky’s stars</dt><dd class="tech">{Math.round(report.best.stars[0] * 100)}–{Math.round(report.best.stars[1] * 100)}%</dd></div>{/if}
								{#if report.samples.some((s) => s.cloudPct !== null)}
									<div><dt>Cloud in the best hours</dt><dd class="tech">{Math.round(Math.max(...report.samples.filter((s) => !report.best || (s.time >= report.best.from && s.time <= report.best.until)).map((s) => s.cloudPct ?? 0)))}% at most</dd></div>
								{/if}
								<div><dt>Coordinates</dt><dd class="tech">{spot.at.lat.toFixed(4)}° N, {spot.at.lon.toFixed(4)}° E</dd></div>
								{#if spot.heightM}<div><dt>Height</dt><dd class="tech">{spot.heightM.toLocaleString('en-IN')} m</dd></div>{/if}
								{#if report.core}<div><dt>Galactic centre, highest</dt><dd class="tech">{report.core.highest.toFixed(0)}° in the {compass(report.core.toward)}{landToward(world.horizon, report.core.toward) >= 1 ? `, land ${landToward(world.horizon, report.core.toward).toFixed(0)}°` : ''}</dd></div>{/if}
							</dl>
							<p class="quiet small">The Bortle class is estimated from the modelled sky brightness with the usual table of sky-quality readings; the scale itself is judged by eye, so treat it as a guide. Darkness is a range between two models of town light, and satellites miss much of the light of white LEDs, so the sky may be brighter still.</p>
							{#if world.horizon}
								<h3>The horizon</h3>
								<HorizonStrip horizon={world.horizon} marks={marks(report)} />
								<p class="quiet small">{world.horizon.rough ? 'A rough horizon worked out on this device from heights about 460 m apart.' : 'Worked out from heights 30 m apart.'} Trees and buildings are not counted. Heights {world.heights.notice}.</p>
							{/if}
						</div>
					</details>
				{/if}

				{#if nearby.length}
					<section aria-labelledby="nearby-heading">
						<h2 id="nearby-heading">Other dark places nearby</h2>
						<ul class="nearby">
							{#each nearby as p (`${p.lat},${p.lon}`)}
								<li>
									<a href={spotHref({ name: shownName(p), alsoCalled: null, kind: p.kind, at: { lat: p.lat, lon: p.lon }, heightM: p.heightM, district: p.district, state: p.state })}>
										<strong>{shownName(p)}</strong>
										<span>{p.km.toFixed(0)} km away, in {p.district}. {seeWords[spotLevel(p)]}.</span>
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				<details class="fold sources">
					<summary><span>Where this comes from</span></summary>
					<div class="inside">
						<p class="small quiet">Places and restricted land: OpenStreetMap (© OpenStreetMap contributors, ODbL). Darkness: two models of town light, the 2025 sky glow (the World Atlas of Artificial Night Sky Brightness, Falchi and others, CC BY-NC 4.0, raised by NASA Black Marble light to 2025) and Hotham’s rule (Hotham 2026, CC BY 4.0) on the same light. {report?.basis === 'forecast' ? 'Cloud: the mean of four weather models (best match, ECMWF, GFS, JMA), and haze, forecast by Open-Meteo.' : ''} How often the sky is clear: {CLEAR_NIGHTS_SOURCE.name}, {CLEAR_NIGHTS_SOURCE.years}. {world ? `Heights: ${world.heights.disclaimer}.` : ''} Photographs: Wikimedia Commons, credited above.</p>
					</div>
				</details>
			</div>

			<!-- The one thing to do: plan a visit. Beside the page on wide screens, along the bottom on phones. -->
			<aside class="plan-bar" aria-label="Plan a visit">
				<div class="plan-card">
					{#if report}
						<p class="plan-night">{nightName[0]!.toUpperCase()}{nightName.slice(1)}: <span class="tone-{report.verdict.tone}">{report.verdict.answer}</span></p>
						{#if report.best}<p class="quiet tabular">Best {range(report.best.from, report.best.until)}</p>{/if}
					{/if}
					<div class="plan-actions">
						<a class="btn" href={planHref}>Plan a visit</a>
						{#if saveItem}<SaveButton labelled item={saveItem} />{/if}
					</div>
				</div>
			</aside>
		</div>
	</article>
{:else}
	<main class="page narrow missing"><div class="loading-block" style:height="20rem" aria-hidden="true"></div></main>
{/if}

<style>
	.missing {
		display: grid;
		gap: var(--space-4);
		justify-items: start;
		padding-top: calc(6rem + env(safe-area-inset-top));
	}
	.lede {
		color: var(--quiet);
		font-size: var(--type-title-3);
	}
	.hero {
		position: relative;
		display: grid;
		align-items: end;
		min-height: min(72svh, 44rem);
		overflow: hidden;
		background:
			radial-gradient(120% 70% at 50% 120%, #1d2c46 0%, transparent 60%),
			linear-gradient(180deg, #0b1220, #121d31);
	}
	.hero.bare {
		min-height: min(46svh, 26rem);
	}
	@media (max-width: 47.99rem) {
		.hero {
			min-height: 58svh;
		}
		.hero.bare {
			min-height: 40svh;
		}
	}
	.hero img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		animation: fade 0.5s var(--ease);
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
	.hero::after {
		content: '';
		position: absolute;
		inset: 0;
		background:
			linear-gradient(180deg, rgb(8 13 24 / 0.55), transparent 26%),
			linear-gradient(0deg, rgb(8 13 24 / 0.9), transparent 50%);
	}
	.hero-words {
		position: relative;
		z-index: 1;
		display: grid;
		gap: var(--space-2);
		width: 100%;
		max-width: calc(var(--page) + 2 * var(--gutter));
		margin: 0 auto;
		padding: 0 var(--gutter) var(--space-6);
	}
	.also,
	.line {
		color: #c9d3e5;
		font-size: var(--type-title-3);
	}
	.gallery-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-5);
		padding-block: var(--space-4) 0;
	}
	.thumbs {
		display: flex;
		gap: var(--space-2);
	}
	.thumbs button {
		width: 4.5rem;
		height: 3.25rem;
		padding: 0;
		overflow: hidden;
		border: 0;
		border-radius: var(--radius-s);
		background: var(--elevated);
		opacity: 0.6;
		transition: opacity 0.2s var(--ease);
	}
	.thumbs button[aria-pressed='true'] {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
		opacity: 1;
	}
	.thumbs img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.credit {
		flex: 1 1 20rem;
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	.layout {
		display: grid;
		gap: var(--space-7);
		padding-top: var(--space-6);
	}
	.main {
		display: grid;
		gap: var(--space-7);
		min-width: 0;
	}
	section {
		display: grid;
		gap: var(--space-3);
		align-content: start;
	}
	.lead {
		max-width: var(--measure);
		font-size: var(--type-title-3);
		line-height: 1.45;
	}
	.unchecked {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-4) var(--space-5);
		border: 1px solid color-mix(in srgb, var(--sodium) 45%, transparent);
		border-radius: var(--radius-m);
		background: color-mix(in srgb, var(--sodium) 6%, transparent);
	}
	.unchecked h2 {
		color: var(--sodium);
		font: 600 var(--type-headline) / 1.3 var(--sans);
	}
	.unchecked p {
		max-width: var(--measure);
	}
	.caution {
		font-weight: 500;
	}
	.facts-row {
		grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
		gap: var(--space-4);
	}
	.facts-row > div {
		padding: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	.facts-row h3 {
		color: var(--quiet);
		font: 500 var(--type-footnote) / 1.3 var(--sans);
	}
	.fact {
		margin-top: var(--space-1);
		font: 400 var(--type-serif-card) / 1.1 var(--serif);
	}
	.facts-row .quiet {
		font-size: var(--type-footnote);
	}
	.night-head {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: var(--space-4);
	}
	.dates {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.pick {
		position: relative;
		cursor: pointer;
	}
	.pick.chosen {
		border-color: var(--text);
		background: var(--text);
		color: var(--ground);
	}
	.pick input {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		pointer-events: auto;
		cursor: pointer;
	}
	.verdict {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-2);
	}
	.answer {
		font: 600 var(--type-title-1) / 1.1 var(--sans);
		letter-spacing: -0.02em;
	}
	.answer.tone-plain {
		color: var(--text);
	}
	.best {
		font-size: var(--type-title-3);
	}
	.why {
		display: grid;
		gap: var(--space-1);
		padding-left: 1.1rem;
		color: var(--quiet);
	}
	.timeline {
		margin-top: var(--space-2);
	}
	.sub {
		margin-top: var(--space-3);
	}
	.things {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
		gap: var(--space-3);
		padding: 0;
		list-style: none;
	}
	.things li {
		display: grid;
		gap: 0.2rem;
		padding: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	.things span {
		font-size: var(--type-subhead);
	}
	.things p {
		font-size: var(--type-subhead);
	}
	.fortnight {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 4.25rem;
		gap: var(--space-2);
		margin: 0 calc(-1 * var(--gutter));
		padding: 0 var(--gutter) var(--space-2);
		overflow-x: auto;
		list-style: none;
		scrollbar-width: none;
	}
	.fortnight button {
		display: grid;
		justify-items: center;
		gap: 0.1rem;
		width: 100%;
		padding: var(--space-3) 0;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	.fortnight button[aria-pressed='true'] {
		border-color: var(--text);
	}
	.fortnight .day {
		color: var(--quiet);
		font-size: var(--type-caption-1);
	}
	.fortnight .num {
		font: 400 var(--type-title-1) / 1 var(--serif);
	}
	.fortnight .word {
		font-size: var(--type-caption-1);
		font-weight: 600;
	}
	.tone-bg-yes .word {
		color: var(--good);
	}
	.tone-bg-maybe .word {
		color: var(--maybe);
	}
	.tone-bg-no .word,
	.tone-bg-plain .word {
		color: var(--quiet);
	}
	.ahead {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: var(--space-2);
		padding: 0;
		list-style: none;
	}
	.ahead button {
		display: grid;
		gap: 0.15rem;
		width: 100%;
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
		text-align: left;
	}
	.ahead button[aria-pressed='true'] {
		border-color: var(--text);
	}
	.ahead button:hover {
		border-color: var(--accent);
	}
	.ahead .moon,
	.ahead .odds {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.ahead .odds b {
		color: var(--good);
		font-weight: 600;
	}
	.not-checked {
		max-width: var(--measure);
		padding: var(--space-3) var(--space-4);
		border-left: 3px solid var(--sodium);
		background: color-mix(in srgb, var(--sodium) 7%, transparent);
	}
	.lists {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: var(--space-5);
		margin-top: var(--space-2);
	}
	.lists h3 {
		margin-bottom: var(--space-2);
	}
	.lists ul {
		display: grid;
		gap: var(--space-3);
		padding: 0;
		list-style: none;
	}
	.lists li {
		display: grid;
		gap: 0.1rem;
	}
	.lists li a {
		font-weight: 500;
	}
	.lists li span {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.lists li span::first-letter {
		text-transform: uppercase;
	}
	.camp-why {
		gap: var(--space-1) !important;
		margin-top: var(--space-2);
		padding-left: 1.1rem !important;
		list-style: disc !important;
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.asks {
		padding-left: 1.1rem !important;
	}
	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: var(--space-3) var(--space-5);
	}
	.facts dt {
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	.nearby {
		display: grid;
		padding: 0;
		list-style: none;
	}
	.nearby a {
		display: grid;
		gap: 0.1rem;
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--line);
		color: var(--text);
		text-decoration: none;
	}
	.nearby a:hover strong {
		color: var(--accent);
	}
	.nearby span {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	/* Plan a visit: a bar along the bottom on phones, above the tab bar; a card beside the page on wide screens. */
	.plan-bar {
		position: sticky;
		z-index: 4;
		bottom: calc(var(--bar) + 0.25rem);
	}
	.plan-card {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-l);
		background: var(--glass);
		box-shadow: var(--shadow-float);
		-webkit-backdrop-filter: blur(20px);
		backdrop-filter: blur(20px);
	}
	.plan-night {
		font-weight: 600;
	}
	.plan-actions {
		display: flex;
		gap: var(--space-2);
	}
	.plan-actions .btn {
		flex: 1;
	}
	@media (max-width: 63.99rem) {
		.layout {
			display: flex;
			flex-direction: column;
		}
		.plan-card .quiet,
		.plan-night {
			display: none;
		}
	}
	@media (min-width: 64rem) {
		.layout {
			grid-template-columns: minmax(0, 1fr) 20rem;
			align-items: start;
		}
		.plan-bar {
			top: 5.5rem;
			bottom: auto;
		}
		.plan-card {
			gap: var(--space-3);
			padding: var(--space-5);
			background: var(--raised);
			box-shadow: var(--shadow-card);
		}
		.plan-actions {
			flex-direction: column;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.hero img {
			animation: none;
		}
	}
</style>
