<script lang="ts">
	import { sights } from '#content/sights.ts';
	import Explainer from '#lib/learn/Explainer.svelte';
	import { starById, stars } from '#lib/tonight/looking.ts';
	import { place } from '#lib/ui/place.svelte.ts';

	// The real stars around Orion, as they rise in the east over India.
	const centre = starById.get(sights.find(({ id }) => id === 'orion')!.anchor)!;
	const R = Math.PI / 180;
	const patch = stars
		.map((star) => ({
			...star,
			y: 150 + (star.ra - centre.ra) * Math.cos(star.dec * R) * 9.5,
			x: 320 - (star.dec - centre.dec) * 9.5
		}))
		.filter(({ x, y }) => x > 0 && x < 640 && y > 0 && y < 300);

	const spoilers = [
		{ name: 'City lights', hides: 1.4, glow: 0.3 },
		{ name: 'Bright Moon', hides: 0.8, glow: 0.22 },
		{ name: 'Haze', hides: 0.7, glow: 0.12 }
	];
	let on = $state<string[]>([]);
	const active = $derived(spoilers.filter(({ name }) => on.includes(name)));
	const faintest = $derived(4.2 - active.reduce((sum, { hides }) => sum + hides, 0));
	const glow = $derived(active.reduce((sum, { glow }) => sum + glow, 0));
	const left = $derived(patch.filter(({ magnitude }) => magnitude <= faintest).length);
</script>

<Explainer
	slug="good-nights"
	nextTitle="Is tonight a good one?"
	sources={[
		{ text: 'NASA on Moon phases', url: 'https://science.nasa.gov/moon/moon-phases/' },
		{ text: 'Open-Meteo on its forecasts', url: 'https://open-meteo.com/en/docs' }
	]}
>
	{#snippet figure()}
		<svg viewBox="0 0 640 300" role="img" aria-label="Stars around Orion. {left} of {patch.length} showing.">
			<rect width="640" height="300" rx="10" fill="color-mix(in oklab, #070d22, #7c86a8 {glow * 100}%)" />
			{#each patch as { id, x, y, magnitude, colour } (id)}
				<circle
					cx={x}
					cy={y}
					r={Math.max(1.3, 4.4 - magnitude * 0.8)}
					fill={colour > 1 ? '#ffd9ae' : '#f2f4ff'}
					class={{ hidden: magnitude > faintest }}
				/>
			{/each}
		</svg>
		<fieldset>
			<legend>Try spoiling the view</legend>
			{#each spoilers as { name } (name)}
				<label><input type="checkbox" value={name} bind:group={on} /> {name}</label>
			{/each}
		</fieldset>
		<p class="quiet">The stars are real. How much each thing hides is only an example, because it changes from night to night.</p>
	{/snippet}

	<h2>Cloud</h2>
	<p>It matters most. In much of India, winter and early spring have the clearest nights, and the monsoon hides the sky for months.</p>
	<h2>Moonlight</h2>
	<p>
		A bright Moon lights up the whole sky. Planets and bright stars still shine through, but faint stars, meteors and the Milky Way fade.
		<a href="/learn/moon-phases">See why the Moon changes</a>.
	</p>
	<h2>Haze</h2>
	<p>Dust and smoke blur the sky and spread city light around. A night can be cloudless and still show few stars. The air is often clearer after rain.</p>
	<h2>City lights</h2>
	<p>
		Lamps light up the air above a city, so faint stars get lost in the glow. This one does not change with the weather. You have to travel away from
		it, or enjoy the Moon and planets, which look good from anywhere.
	</p>

	{#snippet next()}
		<p>Cosmos checks cloud, rain and haze for each night, then tells you if it is worth going out.</p>
		<p><a href="/">See tonight in {place.city.name}</a></p>
	{/snippet}
</Explainer>

<style>
	svg {
		display: block;
		width: 100%;
	}
	rect {
		transition: fill 0.5s;
	}
	circle {
		transition: opacity 0.5s;
	}
	.hidden {
		opacity: 0;
	}
	fieldset {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.5rem;
		margin: 0.75rem 0 0;
		padding: 0;
		border: 0;
	}
	legend {
		padding: 0;
		color: var(--quiet);
	}
	label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
	}
	input {
		width: 1.25rem;
		height: 1.25rem;
		accent-color: var(--amber);
	}
	@media (prefers-reduced-motion: reduce) {
		rect,
		circle {
			transition: none;
		}
	}
</style>
