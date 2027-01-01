<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { meteorShowers } from '#content/meteor-showers.ts';
	import { yearAhead, type Entry } from '#lib/coming-up/calendar.ts';
	import { CLEAR_NIGHTS_SOURCE, loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import { dayOnly, EYE_SAFETY, eventName, sourceOf, usualSky, whatToExpect, whenToLook } from '#lib/coming-up/words.ts';
	import { indiaDate } from '#lib/core/night.ts';
	import { easeOf, eventHref, photoKeyOf, whereFor } from '#lib/events/discover.ts';
	import { kmFrom, loadCatalogue, loadPhotos, type Photos, type Place } from '#lib/places/catalogue.ts';
	import { skyPhoto } from '#lib/places/sky-photos.ts';
	import { clock } from '#lib/tonight/words.ts';
	import { roundPoint } from '#lib/core/location.ts';
	import { chanceFor } from '#lib/tonight/chances.ts';
	import ClearChance from '#lib/ui/ClearChance.svelte';
	import PlaceCard from '#lib/ui/PlaceCard.svelte';
	import { createOutlookProvider, type NightOdds } from '#lib/weather/client.ts';
	import { createPhoneOutlookProvider } from '#lib/weather/on-phone.ts';
	import { isApp } from '#lib/app.ts';
	import { nightOf } from '#lib/core/night.ts';
	import SaveButton from '#lib/ui/SaveButton.svelte';
	import { place } from '#lib/ui/place.svelte.ts';

	// One event, answering what a beginner asks: what is happening, when can I see it, where should I go, and how hard
	// is it. The numbers behind the rating wait in a section for the curious.

	let id = $state<string | null>(null);
	let records = $state.raw<ClearNights | null>(null);
	let recordsDone = $state(false);
	let catalogue = $state.raw<Place[]>([]);
	let photos = $state.raw<Record<string, Photos>>({});
	let outlook = $state.raw<NightOdds[] | null>(null);
	const outlookProvider = isApp ? createPhoneOutlookProvider() : createOutlookProvider();

	function readHash() {
		id = new URLSearchParams(location.hash.slice(1)).get('id');
	}
	afterNavigate(readHash);
	onMount(() => {
		void loadClearNights().then(
			(loaded) => ((records = loaded), (recordsDone = true)),
			() => (recordsDone = true)
		);
		void loadCatalogue().then((loaded) => (catalogue = loaded), () => {});
		void loadPhotos().then((loaded) => (photos = loaded), () => {});
		void outlookProvider.outlook(roundPoint(place.city.at)).then((answer) => answer.ok && (outlook = answer.nights), () => {});
	});

	const city = $derived(place.city);
	const entries = $derived(place.now && recordsDone ? yearAhead(city.at, new Date(), records) : null);
	const entry = $derived<Entry | null>(entries?.find((e) => e.id === id) ?? null);
	const name = $derived(entry ? eventName(entry.event) : '');
	const photo = $derived(entry ? skyPhoto(photoKeyOf(entry)) : null);
	const ease = $derived(entry ? easeOf(entry) : null);
	const where = $derived(entry ? whereFor(entry) : null);
	const night = $derived(entry ? (entry.event.kind === 'meteor-shower' ? entry.event.bestNight : indiaDate(entry.from)) : null);
	/** Dark places within a long drive: those someone has photographed first, then the nearest. */
	const darkPlaces = $derived(
		catalogue
			.filter((p) => p.level === 'excellent' || p.level === 'good')
			.map((p) => ({ place: p, km: kmFrom(p, city.at) }))
			.filter(({ km }) => km < 260)
			.toSorted((a, b) => Number(!photos[a.place.id]) - Number(!photos[b.place.id]) || a.km - b.km)
			.slice(0, 6)
	);
	const ratingLine = { 'worth-it': 'Worth planning for', maybe: 'Maybe worth it', skip: 'Not worth it this time' } as const;
	const about: Record<Entry['event']['kind'], string> = {
		'meteor-shower': 'Every year Earth passes through a trail of dust left by a comet. The grains burn up high in the air as quick streaks of light, and they all seem to fly out from one point in the sky.',
		'lunar-eclipse': 'Earth passes between the Sun and the Moon, and its shadow slides across the Moon. Sunlight bent through Earth’s air can turn the Moon a coppery red.',
		'solar-eclipse': 'The Moon passes in front of the Sun and hides part of it. Seen through eclipse glasses, the Sun looks as if a bite has been taken out of it.'
	};
	const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
	/** The chance of a clear sky for the hours to look, from the outlook up to three months ahead, else how often that date is clear. */
	const chance = $derived.by(() => {
		// Night-sky odds say nothing about a daytime eclipse of the Sun.
		if (!entry || !night || !place.now || entry.event.kind === 'solar-eclipse') return null;
		const hour = new Date(entry.from.getTime() + 5.5 * 3_600_000).getUTCHours();
		return chanceFor({ hours: [], outlook, file: records, at: city.at, date: night, today: nightOf(place.now), window: hour >= 1 && hour < 9 ? 'beforeDawn' : 'evening' });
	});
	const shower = $derived(entry?.event.kind === 'meteor-shower' ? meteorShowers.find(({ id }) => entry.event.kind === 'meteor-shower' && id === entry.event.showerId) : null);
</script>

<svelte:head>
	<title>{name ? `${name} | Cosmos` : 'An event in the sky | Cosmos'}</title>
</svelte:head>

{#if !entries}
	<main class="page narrow pad"><div class="loading-block" style:height="24rem" aria-hidden="true"></div><p class="unseen" role="status">Working out the sky…</p></main>
{:else if !entry}
	<main class="page narrow pad">
		<h1>This event is not coming up</h1>
		<p class="lede">It may be over, or not in the next 12 months as seen from {city.name}.</p>
		<a class="btn" href="/events">See what is coming up</a>
	</main>
{:else}
	<article>
		<header class="hero stays-dark">
			{#if photo}<img src={photo.file} alt="" />{/if}
			<div class="hero-words">
				<p class="rating {entry.rating}">{ratingLine[entry.rating]}, from {city.name}</p>
				<h1>{name}</h1>
				<p class="date">{capital(dayOnly(entry))}</p>
			</div>
		</header>

		<div class="page narrow body">
			<div class="actions">
				{#if night}<a class="btn" href="/explore#f=dark&date={night}">Find a place for that night</a>{/if}
				<SaveButton labelled item={{ kind: 'event', id: entry.id, name, href: eventHref(entry.id), line: dayOnly(entry), photo: photo?.card ?? null }} />
			</div>

			<section aria-labelledby="what">
				<h2 id="what">What’s happening?</h2>
				<p>{about[entry.event.kind]}</p>
				{#each whatToExpect(entry, city.name) as line (line)}<p>{line}</p>{/each}
				{#if entry.event.kind === 'solar-eclipse'}<p class="caution">{EYE_SAFETY}</p>{/if}
			</section>

			<section aria-labelledby="when">
				<h2 id="when">When can I see it?</h2>
				<p class="big-line">{whenToLook(entry)}.</p>
				{#if chance}<ClearChance {chance} />{:else if usualSky(entry)}<p class="quiet">{usualSky(entry)}</p>{/if}
				<p class="quiet">Check the forecast a few days before: Cosmos shows it on any place’s page up to 9 days ahead.</p>
			</section>

			<section aria-labelledby="ease">
				<h2 id="ease">How hard is it to see?</h2>
				{#if ease}<p class="big-line">{ease.word}.</p><p>{ease.line}</p>{/if}
			</section>

			<section aria-labelledby="where">
				<h2 id="where">Where should I go?</h2>
				{#if where}<p>{where.line}</p>{/if}
				{#if where?.dark && darkPlaces.length}
					<ul class="rail places">
						{#each darkPlaces as { place: p, km } (p.id)}<li><PlaceCard place={p} photos={photos[p.id] ?? null} {km} size="rail" date={night} /></li>{/each}
					</ul>
				{/if}
			</section>

			<details class="fold">
				<summary><span>For the curious<small>The numbers behind the rating</small></span></summary>
				<div class="inside">
					<dl class="facts">
						{#if entry.event.kind === 'meteor-shower'}
							<div><dt>Peak</dt><dd class="tech">{entry.event.peak.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} IST</dd></div>
							<div><dt>Best hours here</dt><dd class="tech">{clock(entry.event.best.from)} to {clock(entry.event.best.until)}</dd></div>
							<div><dt>Zenithal hourly rate</dt><dd class="tech">{shower?.hourlyRate ?? '—'}</dd></div>
							<div><dt>Most an hour here, dark sky</dt><dd class="tech">{Math.round(entry.event.mostPerHour)}</dd></div>
							<div><dt>Radiant height</dt><dd class="tech">{Math.round(entry.event.radiantAltitude)}°</dd></div>
							{#if shower}<div><dt>Radiant (RA, Dec)</dt><dd class="tech">{shower.radiant.ra}°, {shower.radiant.dec > 0 ? '+' : ''}{shower.radiant.dec}°</dd></div>{/if}
							<div><dt>Moon lit</dt><dd class="tech">{Math.round(entry.event.moonLit * 100)}%{entry.event.moonUp ? ', up' : ', below the horizon'}</dd></div>
						{:else}
							<div><dt>Begins</dt><dd class="tech">{clock(entry.event.begins)}</dd></div>
							<div><dt>Deepest</dt><dd class="tech">{clock(entry.event.peak)}</dd></div>
							<div><dt>Ends</dt><dd class="tech">{clock(entry.event.ends)}</dd></div>
							{#if entry.event.kind === 'solar-eclipse'}<div><dt>Sun covered</dt><dd class="tech">{entry.event.coveredPct.toFixed(1)}%</dd></div>{/if}
							{#if entry.event.kind === 'lunar-eclipse'}<div><dt>Type</dt><dd class="tech">{entry.event.type}</dd></div>{/if}
							<div><dt>Seen from {city.name}</dt><dd class="tech">{entry.event.seen ? `${clock(entry.event.seen.from)} to ${clock(entry.event.seen.until)}` : 'No'}</dd></div>
						{/if}
						{#if entry.clearPct !== null}<div><dt>Clear nights then</dt><dd class="tech">{Math.round(entry.clearPct)}%</dd></div>{/if}
					</dl>
					<p class="small quiet"><a href={sourceOf(entry.event).url}>{sourceOf(entry.event).text}</a>. How often skies are clear: {CLEAR_NIGHTS_SOURCE.name}.</p>
				</div>
			</details>

			{#if photo}
				<p class="credit">Photo: <a href={photo.page}>{photo.author}</a>, {photo.licence}. {photo.caption} It shows what such an event looks like, not this one.</p>
			{/if}
		</div>
	</article>
{/if}

<style>
	.pad {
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
		min-height: min(78svh, 40rem);
		overflow: hidden;
		background: linear-gradient(180deg, #121d31, #0b1220);
	}
	.hero img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.hero::after {
		content: '';
		position: absolute;
		inset: 0;
		background:
			linear-gradient(180deg, rgb(8 13 24 / 0.55), transparent 28%),
			linear-gradient(0deg, rgb(8 13 24 / 0.92), transparent 55%);
	}
	.hero-words {
		position: relative;
		z-index: 1;
		display: grid;
		gap: var(--space-2);
		width: 100%;
		max-width: calc(48rem + 2 * var(--gutter));
		margin: 0 auto;
		padding: 0 var(--gutter) var(--space-6);
	}
	.rating {
		color: var(--good);
		font-weight: 500;
	}
	.rating.maybe {
		color: var(--maybe);
	}
	.rating.skip {
		color: var(--quiet);
	}
	.date {
		color: #c9d3e5;
		font-size: var(--type-title-3);
	}
	.body {
		display: grid;
		gap: var(--space-7);
		padding-top: var(--space-6);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}
	section {
		display: grid;
		gap: var(--space-3);
	}
	section h2 {
		margin-bottom: var(--space-1);
	}
	section > p {
		max-width: var(--measure);
	}
	.big-line {
		font: 600 var(--type-title-2) / 1.25 var(--sans);
		letter-spacing: -0.015em;
	}
	.caution {
		padding: var(--space-3) var(--space-4);
		border-left: 3px solid var(--sodium);
		background: color-mix(in srgb, var(--sodium) 8%, transparent);
	}
	.places {
		grid-auto-columns: min(70%, 16rem);
		margin-top: var(--space-2);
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
	.credit {
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
</style>
