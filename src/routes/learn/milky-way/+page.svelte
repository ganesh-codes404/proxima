<script lang="ts">
	import { onMount } from 'svelte';
	import { nextMilkyWay } from '#lib/coming-up/calendar.ts';
	import { clearPct, loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import { dayOnly, outOfTen } from '#lib/coming-up/words.ts';
	import { indiaDate } from '#lib/core/night.ts';
	import Explainer from '#lib/learn/Explainer.svelte';
	import { roughly } from '#lib/tonight/words.ts';
	import SkyPanel from '#lib/ui/SkyPanel.svelte';
	import { place } from '#lib/ui/place.svelte.ts';

	const gaze = { ids: ['galaxy'] };
	let records = $state.raw<ClearNights | null>(null);
	onMount(async () => {
		records = await loadClearNights().catch(() => null);
	});
	const today = $derived(place.now && indiaDate(place.now));
	const chance = $derived(today && nextMilkyWay(place.city.at, new Date()));
	const clear = $derived(chance ? clearPct(records, place.city.at, chance.from) : null);

	const scatter = Array.from({ length: 260 }, (_, i) => {
		const x = (((i * 0.618034) % 1) * 2 - 1) * 270;
		const spread = 5 + 34 * Math.exp(-((x / 62) ** 2));
		return { x: 320 + x, y: 130 + (((i * 0.754878) % 1) * 2 - 1) * spread, r: 0.5 + ((i * 0.41) % 1) };
	});
</script>

<Explainer
	slug="milky-way"
	nextTitle="When to see it"
	sources={[
		{ text: 'NASA on the Milky Way', url: 'https://imagine.gsfc.nasa.gov/science/objects/milkyway1.html' },
		{ text: 'NASA on galaxies', url: 'https://science.nasa.gov/universe/galaxies/' }
	]}
>
	{#snippet figure()}
		{#if chance}
			<div class="sky">
				<SkyPanel city={place.city} time={new Date((chance.from.getTime() + chance.until.getTime()) / 2)} things={[]} {gaze} cloudPct={null} haze={null} />
			</div>
			<p class="quiet caption">
				The sky from a dark place near {place.city.name}, {dayOnly(chance)}. It is brighter than eyes see, more like a long photo. Press "In the city" to see what street lights hide.
			</p>
		{/if}
	{/snippet}

	<p>
		The Milky Way is our galaxy: a huge, flat disc of at least 100 billion stars. The Sun is one of them, about halfway out from the middle. Every star
		you can see with your eyes alone belongs to it.
	</p>
	<p>
		Because we live inside the disc, we see it edge-on. Look along the disc and countless distant stars blur into a pale band across the sky. That
		band is what people mean when they say they saw the Milky Way. In India it is also called Akash Ganga, the river in the sky.
	</p>
	<div class="drawing">
		<svg viewBox="0 0 640 260" role="img" aria-label="Drawing: our galaxy from the side, a thin disc with a bulge in the middle. The Sun and Earth are about halfway out.">
			<defs>
				<radialGradient id="bulge"><stop offset="0" stop-color="#ffe9c9" stop-opacity="0.9" /><stop offset="1" stop-color="#ffe9c9" stop-opacity="0" /></radialGradient>
				<radialGradient id="disc"><stop offset="0" stop-color="#b9c4ee" stop-opacity="0.75" /><stop offset="1" stop-color="#b9c4ee" stop-opacity="0" /></radialGradient>
			</defs>
			<ellipse cx="320" cy="130" rx="290" ry="17" fill="url(#disc)" />
			<ellipse cx="320" cy="130" rx="85" ry="44" fill="url(#bulge)" />
			{#each scatter as { x, y, r }, i (i)}<circle cx={x} cy={y} {r} fill="#fff6e4" opacity="0.8" />{/each}
			<circle cx="465" cy="130" r="5" fill="#eeebe4" stroke="#0e0f10" stroke-width="2" />
			<g fill="none" stroke="#eeebe4" stroke-width="1.5">
				<path d="M465 120V66" /><path d="M453 130H398m8 -5l-8 5l8 5" /><path d="M465 66m-5 8l5 -8l5 8" />
			</g>
			<text x="474" y="164">You are here</text>
			<text x="465" y="42" text-anchor="middle">Looking out: few stars</text>
			<text x="320" y="218" text-anchor="middle">Looking along it: the Milky Way</text>
			<path d="M380 196L418 140" stroke="#94979c" />
		</svg>
		<p class="quiet caption">Our galaxy from the side. A drawing, not a photo.</p>
	</div>
	<h2>What to expect</h2>
	<p>
		It looks like a faint, cloudy glow. Photos show more colour than eyes can, because cameras collect light for longer. City lights, haze or a bright
		Moon hide it completely, so you need a dark place and a Moonless night.
	</p>

	{#snippet next()}
		{#if chance}
			<p>
				From a dark place near {place.city.name}, the bright middle of the Milky Way is next well up, with no Moon,
				<strong>{dayOnly(chance)}</strong>, from {roughly(chance.from)} to {roughly(chance.until)}.
			</p>
			{#if clear !== null}<p class="quiet">At that time of year, {outOfTen(clear)} nights are usually clear.</p>{/if}
		{/if}
		<p><a href="/coming-up">See which nights have no Moon</a></p>
	{/snippet}
</Explainer>

<style>
	.sky {
		margin-inline: -1.25rem;
	}
	.drawing {
		margin: 2rem 0;
	}
	svg {
		display: block;
		width: 100%;
	}
	text {
		fill: var(--text);
		font-size: 20px;
	}
	@media (max-width: 40rem) {
		text {
			font-size: 27px;
		}
	}
</style>
