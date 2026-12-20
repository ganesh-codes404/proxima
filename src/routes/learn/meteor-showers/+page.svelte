<script lang="ts">
	import { onMount } from 'svelte';
	import { isShower, nextGood, yearAhead } from '#lib/coming-up/calendar.ts';
	import { loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import { eventName, usualSky, whenToLook } from '#lib/coming-up/words.ts';
	import Explainer from '#lib/learn/Explainer.svelte';
	import { place } from '#lib/ui/place.svelte.ts';

	let records = $state.raw<ClearNights | null>(null);
	onMount(async () => {
		records = await loadClearNights().catch(() => null);
	});
	const shower = $derived(place.now && nextGood(yearAhead(place.city.at, place.now, records).filter(isShower)));

	// The same scatter of dust every time.
	const dust = Array.from({ length: 150 }, (_, i) => {
		const along = (i * 0.618034) % 1;
		const across = (((i * 0.754878) % 1) - 0.5) * 34 * (0.6 + 0.4 * Math.sin(i));
		return { x: 255 + along * 330 + across * 0.6, y: 12 + along * 270 - across * 0.75, r: 0.7 + ((i * 0.37) % 1) * 0.9 };
	});
</script>

<Explainer
	slug="meteor-showers"
	nextTitle="When to see one"
	sources={[
		{ text: 'NASA Space Place', url: 'https://spaceplace.nasa.gov/meteor-shower/en/' },
		{ text: 'International Meteor Organization calendar', url: 'https://www.imo.net/meteor-shower-calendar-2027/' }
	]}
>
	{#snippet figure()}
		<svg viewBox="0 0 640 300" role="img" aria-label="Drawing: Earth travels around the Sun and once a year passes through a band of dust left by a comet.">
			<defs>
				<radialGradient id="sun"><stop offset="0.25" stop-color="#ffe7b0" /><stop offset="1" stop-color="#ffe7b0" stop-opacity="0" /></radialGradient>
			</defs>
			<circle cx="60" cy="150" r="75" fill="url(#sun)" />
			<circle cx="60" cy="150" r="24" fill="#ffe7b0" />
			<circle cx="60" cy="150" r="363" fill="none" stroke="#94979c" stroke-dasharray="3 6" />
			{#each dust as { x, y, r }, i (i)}<circle cx={x} cy={y} {r} fill="#d8c7a8" />{/each}
			<circle cx="423" cy="150" r="13" fill="#8fb0f0" />
			<path d="M423 137a13 13 0 0 1 0 26z" fill="#23252b" />
			<text x="60" y="206" text-anchor="middle">Sun</text>
			<text x="446" y="140">Earth</text>
			<text x="244" y="32" text-anchor="end">Comet dust</text>
			<text x="385" y="282" text-anchor="end">Earth's path</text>
		</svg>
		<p class="quiet caption">Not to scale.</p>
	{/snippet}

	<p>
		A shooting star is not a star. It is a speck of space dust, often no bigger than a grain of sand, hitting the air so fast that it glows and
		burns up high above you. It is gone in a second.
	</p>
	<p>
		Comets leave trails of this dust behind them. Earth crosses some of those trails at the same time every year, and for a few nights there are far
		more shooting stars than usual. That is a meteor shower. The Geminids in December are unusual, because their dust comes from an object that looks
		like an asteroid.
	</p>
	<h2>How to watch</h2>
	<p>
		You need no equipment. Go somewhere dark, lie back and look at as much sky as you can. Give your eyes about 30 minutes without your phone.
		Meteors can appear anywhere, so there is no one spot to stare at.
	</p>
	<p>
		News reports often promise 100 an hour. That number assumes a perfect sky and the shower straight overhead. Most people see far fewer, and a
		bright Moon can hide nearly all of them. Cosmos allows for both.
	</p>

	{#snippet next()}
		{#if shower}
			<p>
				From {place.city.name}, the {shower.rating === 'worth-it' ? 'next one worth planning for' : 'best chance in the next 12 months'} is the <strong>{eventName(shower.event)}</strong>. {whenToLook(shower)}.
			</p>
			<p class="quiet">{usualSky(shower)}</p>
		{:else if place.now}
			<p>No meteor shower in the next 12 months is worth planning for from {place.city.name}.</p>
		{/if}
		<p><a href="/coming-up">See the next 12 months</a></p>
	{/snippet}
</Explainer>

<style>
	svg {
		display: block;
		width: 100%;
		overflow: hidden;
	}
	text {
		fill: var(--text);
		font-size: 20px;
		paint-order: stroke;
		stroke: var(--ground);
		stroke-width: 5px;
	}
	@media (max-width: 40rem) {
		text {
			font-size: 28px;
		}
	}
</style>
