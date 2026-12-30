<script lang="ts">
	import nebula from '#content/art/orion-nebula.webp';
	import { tonight } from '#lib/sky/engine.ts';
	import { globe } from '#lib/sky/globe.ts';
	import { worlds } from '#lib/closer/worlds.ts';
	import { besideEarth, million, travelTime } from '#lib/closer/words.ts';
	import { planetHours } from '#lib/tonight/looking.ts';
	import { clock } from '#lib/tonight/words.ts';
	import Header from '#lib/ui/Header.svelte';
	import { place } from '#lib/ui/place.svelte.ts';
	import WorldView from '#lib/ui/WorldView.svelte';

	let { data } = $props();
	const world = $derived(worlds.find(({ id }) => id === data.id));
	const now = $derived(place.now);
	const night = $derived(now && tonight(place.city.at, now));
	const up = $derived(world && night && planetHours(world.body, place.city.at, night));
	const seen = $derived(world && now && globe(world.body, place.city.at, now));
	const title = $derived(world?.name ?? 'The Orion Nebula');
	const others = $derived([...worlds.map(({ id, name }) => ({ id, name })), { id: 'orion-nebula', name: 'Orion Nebula' }].filter(({ id }) => id !== data.id));
</script>

<svelte:head>
	<title>{title}, up close | Cosmos</title>
	<meta name="description" content="{title}, up close: what it really looks like, and how to find it from your Indian town." />
</svelte:head>

<div class="space stays-dark">
	{#if world}
		{#key world.id}<WorldView {world} {seen} />{/key}
	{:else}
		<img src={nebula} alt="The Orion Nebula: glowing pink and violet clouds of gas around a bright cluster of young stars." />
	{/if}
	<div class="over">
		<Header />
		<h1 class={{ plain: !world }}>{title}</h1>
	</div>
</div>

<main class="page">
	{#if world}
		<p class="display light">{#if seen}This light left {world.name.replace('The', 'the')} {travelTime(seen.lightSeconds)} ago.{:else}Look closer.{/if}</p>
		<dl>
			<div><dt>Distance now</dt><dd>{seen ? million(seen.distanceKm) : '…'}</dd></div>
			<div><dt>Up tonight</dt><dd>{night ? (up ? `${clock(up.from)} to ${clock(up.until)}` : 'Not tonight') : '…'}</dd></div>
		</dl>
		<h2>From where you stand</h2>
		<p>{world.eyes}</p>
		<h2>If you were there</h2>
		<p>{besideEarth(world)}</p>
		{#each world.facts as fact (fact)}<p>{fact}</p>{/each}
		<p class="quiet small">
			{world.id === 'moon' ? 'Drawn from maps made by NASA’s Lunar Reconnaissance Orbiter.' : `Drawn from spacecraft pictures, with the Sun and tilt worked out for ${place.city.name} now. Its brightness is raised so you can see it, and its spin is sped up.`}
			<a href={world.source}>Facts from NASA</a>.
			{#if world.id !== 'moon'}Map by <a href="https://www.solarsystemscope.com/textures/">Solar System Scope</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.{/if}
		</p>
	{:else}
		<p class="display light">This light has been travelling for about 1,500 years.</p>
		<h2>From where you stand</h2>
		<p>Find Orion, then look just below the three stars of his belt. On a dark night the middle of his sword looks slightly misty. That mist is this.</p>
		<p>Binoculars show a small grey glow. Cameras collect light for much longer than eyes can, so only they see the colours.</p>
		<h2>If you were there</h2>
		<p>It is a cloud of gas and dust where thousands of stars are being born.</p>
		<p class="quiet small">
			<a href="https://esahubble.org/images/heic0601a/">Hubble's sharpest view of the Orion Nebula</a>. Credit: NASA, ESA, M. Robberto (Space Telescope Science Institute/ESA) and
			the Hubble Space Telescope Orion Treasury Project Team, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
		</p>
	{/if}
	<nav aria-label="More to see up close">
		<h2>Go somewhere else</h2>
		{#each others as { id, name } (id)}<a class="display" href="/closer/{id}">{name}</a>{/each}
	</nav>
</main>

<style>
	.space {
		position: relative;
		height: calc(100svh - var(--bar) - 5.5rem);
		min-height: 30rem;
		overflow: hidden;
		background: #000;
	}
	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.over {
		position: relative;
		pointer-events: none;
	}
	.over :global(:is(a, button)) {
		pointer-events: auto;
	}
	h1 {
		max-width: 46rem;
		margin: 0.4rem auto 0;
		padding: 0 1.25rem;
		font-size: clamp(3.5rem, 16vw, 8rem);
		line-height: 0.95;
		letter-spacing: -0.045em;
		mix-blend-mode: difference;
	}
	h1.plain {
		font-size: clamp(3rem, 13vw, 6.5rem);
		mix-blend-mode: normal;
		text-shadow: 0 0 24px rgb(0 0 0 / 0.6);
	}
	.light {
		margin-bottom: 1.5rem;
		font-size: var(--type-display);
	}
	main h2 {
		margin: 2.5rem 0 0.7rem;
	}
	main > p + p {
		margin-top: 0.7rem;
	}
	.small {
		margin-top: 2rem !important;
		font-size: var(--type-subhead);
	}
	dl {
		display: grid;
		grid-template-columns: 1fr 1fr;
		margin: 0;
		border-block: 1px solid var(--line);
	}
	dl div {
		padding: 0.8rem 0 0.9rem;
	}
	dl div + div {
		padding-left: 1rem;
		border-left: 1px solid var(--line);
	}
	dt {
		color: var(--faint);
		font-size: var(--type-subhead);
	}
	dd {
		margin: 0.15rem 0 0;
		font-size: var(--type-callout);
	}
	nav {
		margin-top: 3rem;
		border-top: 1px solid var(--line);
	}
	nav h2 {
		margin: 1rem 0 0.5rem;
		color: var(--quiet);
		font: 400 var(--type-subhead) var(--body);
		letter-spacing: 0;
		text-transform: none;
	}
	nav a {
		display: inline-block;
		padding: 0.4rem 1.4rem 0.4rem 0;
		font-size: var(--type-large-title);
		text-decoration: none;
	}
</style>
