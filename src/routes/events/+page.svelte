<script lang="ts">
	import { onMount } from 'svelte';
	import { moonPhases, nextGood, nextMilkyWay, yearAhead } from '#lib/coming-up/calendar.ts';
	import { CLEAR_NIGHTS_SOURCE, loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import { eventName } from '#lib/coming-up/words.ts';
	import { indiaDate } from '#lib/core/night.ts';
	import { tonight } from '#lib/sky/engine.ts';
	import { planetHours, planets } from '#lib/tonight/looking.ts';
	import { clock, fullDate } from '#lib/tonight/words.ts';
	import { skyPhoto } from '#lib/places/sky-photos.ts';
	import EventCard from '#lib/ui/EventCard.svelte';
	import { place } from '#lib/ui/place.svelte.ts';

	// Events, by what people want to see: meteor showers, the Moon, the planets, the Milky Way and eclipses. Each is
	// rated for the person's town, and each says how hard it is to see and where to go for it.

	let records = $state.raw<ClearNights | null>(null);
	let recordsFailed = $state(false);
	onMount(async () => {
		try {
			records = await loadClearNights();
		} catch {
			recordsFailed = true;
		}
	});

	const city = $derived(place.city);
	const today = $derived(place.now && indiaDate(place.now));
	const entries = $derived.by(() => {
		if (!today || !(records || recordsFailed)) return null;
		return yearAhead(city.at, new Date(), records);
	});
	const featured = $derived(entries && nextGood(entries));
	const showers = $derived(entries?.filter(({ event }) => event.kind === 'meteor-shower') ?? []);
	const lunar = $derived(entries?.filter(({ event }) => event.kind === 'lunar-eclipse') ?? []);
	const solar = $derived(entries?.filter(({ event }) => event.kind === 'solar-eclipse') ?? []);
	const phases = $derived.by(() => {
		if (!today) return [];
		const start = new Date();
		return moonPhases(start, new Date(start.getTime() + 62 * 86_400_000)).filter(({ phase }) => phase === 'new' || phase === 'full').slice(0, 4);
	});
	const night = $derived(place.now && tonight(city.at, place.now));
	const planetsTonight = $derived(night ? planets.map((planet) => ({ planet, up: planetHours(planet, city.at, night) })) : []);
	const milkyWay = $derived(today && place.now ? nextMilkyWay(city.at, place.now) : null);

	const planetLine: Record<string, string> = {
		Mercury: 'Small and quick, never far from the Sun: look low in the twilight.',
		Venus: 'The brightest point in the sky after the Moon. Unmistakable.',
		Mars: 'A steady orange-red point that does not twinkle.',
		Jupiter: 'Bright and cream-coloured. Binoculars show up to four of its moons.',
		Saturn: 'A steady golden point. Any small telescope shows its rings.'
	};
	const milkyPhoto = skyPhoto('milky-way');
</script>

<svelte:head>
	<title>Coming up in the sky | Cosmos</title>
	<meta name="description" content="Meteor showers, eclipses, the Moon, the planets and the Milky Way over the next 12 months, rated for your town in India." />
</svelte:head>

<main class="page">
	<header class="intro">
		<h1>Coming up in the sky</h1>
		<p class="lede">Meteor showers, eclipses, the Moon, the planets and the Milky Way over the next 12 months, rated for {city.name}.</p>
		<nav class="jump" aria-label="Kinds of event">
			<a class="chip" href="#meteors">Meteor showers</a>
			<a class="chip" href="#moon">The Moon</a>
			<a class="chip" href="#planets">Planets</a>
			<a class="chip" href="#milky-way">Milky Way</a>
			<a class="chip" href="#eclipses">Eclipses of the Sun</a>
		</nav>
	</header>

	<!-- The sections are always on the page, so a link to one finds it; their contents wait for the year to be worked out. -->
	{#if !entries}
		<div class="loading-block" style:height="20rem" aria-hidden="true"></div>
		<p class="unseen" role="status">Working out the next 12 months…</p>
		<noscript><p>Cosmos works out the sky on your device, so it needs JavaScript.</p></noscript>
	{/if}
		{#if recordsFailed}<p class="note" role="status">How often the sky is clear did not load, so ratings count only the sky itself.</p>{/if}
		{#if featured}
			<section aria-labelledby="next-heading" class="featured">
				<h2 id="next-heading" class="unseen">The next one worth planning for</h2>
				<EventCard entry={featured} town={city.name} wide />
			</section>
		{/if}

		<section id="meteors" aria-labelledby="meteors-heading">
			<div class="section-head">
				<div>
					<h2 id="meteors-heading">Meteor showers</h2>
					<p>Shooting stars from one point in the sky, on the same nights every year. No telescope needed, just a dark place and patience.</p>
				</div>
			</div>
			{#if !entries}
				<div class="loading-block" style:height="8rem" aria-hidden="true"></div>
			{:else if showers.length}
				<ul class="grid">{#each showers as entry (entry.id)}<li><EventCard {entry} town={city.name} compact /></li>{/each}</ul>
			{:else}
				<p class="quiet">No shower in the next 12 months.</p>
			{/if}
		</section>

		<section id="moon" aria-labelledby="moon-heading">
			<div class="section-head">
				<div>
					<h2 id="moon-heading">The Moon</h2>
					<p>The easiest thing in the night sky, from anywhere. Its phase also decides how dark the rest of the sky gets.</p>
				</div>
			</div>
			<ul class="phases">
				{#each phases as phase (phase.time.toISOString())}
					<li>
						<strong class="serif">{eventName(phase)}</strong>
						<span>{fullDate(indiaDate(phase.time))}</span>
						<small>{phase.phase === 'new' ? 'The darkest nights of the month: best for stars and the Milky Way.' : 'Rises at sunset, bright all night: best for the Moon itself, worst for faint stars.'}</small>
					</li>
				{/each}
			</ul>
			{#if !entries}
				<div></div>
			{:else if lunar.length}
				<h3 class="sub">Eclipses of the Moon</h3>
				<ul class="grid">{#each lunar as entry (entry.id)}<li><EventCard {entry} town={city.name} compact /></li>{/each}</ul>
			{:else}
				<p class="quiet">No eclipse of the Moon in the next 12 months.</p>
			{/if}
		</section>

		<section id="planets" aria-labelledby="planets-heading">
			<div class="section-head">
				<div>
					<h2 id="planets-heading">Planets tonight</h2>
					<p>Planets shine steadily where stars twinkle. These are the hours each is well clear of the horizon over {city.name} tonight.</p>
				</div>
			</div>
			<ul class="planets">
				{#each planetsTonight as { planet, up } (planet)}
					<li class={{ down: !up }}>
						<strong class="serif">{planet}</strong>
						<span class="tabular">{up ? `${clock(up.from)} to ${clock(up.until)}` : 'Not up in the dark tonight'}</span>
						<small>{planetLine[planet]}</small>
					</li>
				{/each}
			</ul>
		</section>

		<section id="milky-way" aria-labelledby="milky-heading" class="milky">
			<div class="milky-picture stays-dark">
				{#if milkyPhoto}<img src={milkyPhoto.file} alt="" loading="lazy" decoding="async" />{/if}
			</div>
			<div class="milky-words">
				<h2 id="milky-heading">The Milky Way</h2>
				<p>Our own galaxy, seen edge-on: a pale river of light across the sky. It needs a dark place, a moonless night, and its bright centre above the horizon.</p>
				{#if milkyWay}
					<p class="next">Next good night from {city.name}: <strong>{fullDate(milkyWay.date)}</strong>, <span class="tabular">{clock(milkyWay.from)} to {clock(milkyWay.until)}</span>.</p>
					<a class="btn" href="/explore#f=dark&date={milkyWay.date}">Find a dark place for that night</a>
				{:else if today}
					<p class="next">Its centre is not well placed in a dark, moonless sky from {city.name} in the next year.</p>
				{/if}
				{#if milkyPhoto}<p class="credit">Photo: <a href={milkyPhoto.page}>{milkyPhoto.author}</a>, {milkyPhoto.licence}. {milkyPhoto.caption}</p>{/if}
			</div>
		</section>

		<section id="eclipses" aria-labelledby="eclipses-heading">
			<div class="section-head">
				<div>
					<h2 id="eclipses-heading">Eclipses of the Sun</h2>
					<p>Never look at the Sun without certified eclipse glasses, marked ISO 12312-2.</p>
				</div>
			</div>
			{#if !entries}
				<div class="loading-block" style:height="8rem" aria-hidden="true"></div>
			{:else if solar.length}
				<ul class="grid">{#each solar as entry (entry.id)}<li><EventCard {entry} town={city.name} compact /></li>{/each}</ul>
			{:else}
				<p class="quiet">No eclipse of the Sun visible from {city.name} in the next 12 months.</p>
			{/if}
		</section>

		<details class="fold sources">
			<summary><span>Where this comes from</span></summary>
			<div class="inside">
				<p class="small">Showers: the International Meteor Organization's calendar; dates are worked out on your device for any year. Eclipses: worked out on your device and checked against NASA's eclipse dates. How often skies are clear: {CLEAR_NIGHTS_SOURCE.name}, {CLEAR_NIGHTS_SOURCE.years}. Event photographs show what such an event looks like, not the event itself; each is credited on its page.</p>
			</div>
		</details>
</main>

<style>
	main {
		display: grid;
		gap: var(--space-8);
		padding-top: calc(5.5rem + env(safe-area-inset-top));
	}
	.intro {
		display: grid;
		gap: var(--space-4);
		max-width: 48rem;
	}
	.lede {
		color: var(--quiet);
		font-size: var(--type-title-3);
		line-height: 1.4;
	}
	.jump {
		display: flex;
		gap: var(--space-2);
		margin: var(--space-2) calc(-1 * var(--gutter)) 0;
		padding: 0 var(--gutter);
		overflow-x: auto;
		scrollbar-width: none;
	}
	section {
		scroll-margin-top: 5rem;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
		gap: var(--space-3);
		padding: 0;
		list-style: none;
	}
	.sub {
		margin: var(--space-6) 0 var(--space-4);
	}
	.phases,
	.planets {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: var(--space-3);
		padding: 0;
		list-style: none;
	}
	.phases li,
	.planets li {
		display: grid;
		gap: 0.25rem;
		padding: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	.phases strong,
	.planets strong {
		font-size: var(--type-serif-card);
		font-weight: 400;
		line-height: 1.05;
	}
	.phases span,
	.planets span {
		font-weight: 500;
	}
	.phases small,
	.planets small {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.planets .down {
		background: transparent;
	}
	.planets .down span {
		color: var(--quiet);
		font-weight: 400;
	}
	.milky {
		display: grid;
		gap: var(--space-5);
		align-items: center;
	}
	.milky-picture {
		overflow: hidden;
		aspect-ratio: 16 / 10;
		border-radius: var(--radius-l);
		background: linear-gradient(180deg, #121d31, #0b1220);
	}
	.milky-picture img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.milky-words {
		display: grid;
		gap: var(--space-4);
		justify-items: start;
		max-width: var(--measure);
	}
	.milky-words > p:first-of-type {
		font-size: var(--type-title-3);
		line-height: 1.4;
	}
	.credit {
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	@media (min-width: 56rem) {
		.milky {
			grid-template-columns: 1.3fr 1fr;
			gap: var(--space-7);
		}
	}
	.note {
		color: var(--sodium);
	}
</style>
