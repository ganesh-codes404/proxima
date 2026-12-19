<script lang="ts">
	import Explainer from '#lib/learn/Explainer.svelte';
	import { tonight } from '#lib/sky/engine.ts';
	import { eveningOf, whatToSee } from '#lib/tonight/looking.ts';
	import { roughly, whereabouts } from '#lib/tonight/words.ts';
	import { place } from '#lib/ui/place.svelte.ts';

	const things = $derived.by(() => {
		if (!place.now) return [];
		const evening = eveningOf(tonight(place.city.at, place.now), null, place.now);
		return evening ? whatToSee(place.city.at, evening) : [];
	});
	const moons = [-78, -44, 36, 62];
</script>

<Explainer
	slug="without-a-telescope"
	nextTitle="Up tonight"
	sources={[
		{ text: "NASA on Jupiter's moons", url: 'https://science.nasa.gov/jupiter/jupiter-moons/' },
		{ text: 'NASA on galaxies', url: 'https://science.nasa.gov/universe/galaxies/' }
	]}
>
	{#snippet figure()}
		<div class="views">
			{#each ['Your eyes', 'Steady binoculars', 'A small telescope'] as label, i (label)}
				<div>
					<svg viewBox="-100 -100 200 200" aria-hidden="true">
						<circle r="98" fill="#0d1738" stroke="#2a3352" />
						{#if i === 0}
							<circle r="11" fill="#ffeccb" opacity="0.15" /><circle r="4" fill="#ffeccb" />
						{:else if i === 1}
							<circle r="6" fill="#ffeccb" />
							{#each moons as x (x)}<circle cx={x * 0.55} cy={x * 0.12} r="1.6" fill="#f4efe4" />{/each}
						{:else}
							<clipPath id="disc"><ellipse rx="25" ry="23.5" /></clipPath>
							<g transform="rotate(12)">
								<ellipse rx="25" ry="23.5" fill="#f3dfbf" />
								<g clip-path="url(#disc)" fill="#b98a63"><rect x="-26" y="-11" width="52" height="5" /><rect x="-26" y="5" width="52" height="6" /></g>
								{#each moons as x (x)}<circle cx={x} r="2.4" fill="#f4efe4" />{/each}
							</g>
						{/if}
					</svg>
					<p>{label}</p>
				</div>
			{/each}
		</div>
		<p class="quiet caption">Roughly how Jupiter looks each way. This is a drawing, not a photo.</p>
	{/snippet}

	<h2>From a city balcony</h2>
	<p>
		The Moon, the brightest stars and five planets: Mercury, Venus, Mars, Jupiter and Saturn. Planets look like very bright stars that hardly
		twinkle. Patterns such as Orion and the Big Dipper are easy too.
	</p>
	<h2>From a dark place</h2>
	<p>
		Thousands of stars, the Milky Way, meteors and, on a Moonless night, the Andromeda galaxy. It is a faint smudge whose light set out about two and
		a half million years ago.
	</p>
	<h2>With ordinary binoculars</h2>
	<p>
		Craters on the Moon and the four biggest moons of Jupiter. Rest your elbows on a wall to keep them steady. Saturn's rings and the bands of Jupiter
		need a telescope.
	</p>
	<p>Whatever you use, stay away from bright screens for about 30 minutes. Your eyes slowly get better at seeing in the dark.</p>
	<p><strong>Never point binoculars or a telescope at the Sun.</strong> It can blind you in an instant.</p>

	{#snippet next()}
		{#if things.length}
			<ul>
				{#each things as thing (thing.id)}
					<li><strong>{thing.name}</strong>, around {roughly(thing.time)}, {whereabouts(thing)}</li>
				{/each}
			</ul>
		{/if}
		<p><a href="/">See if tonight in {place.city.name} is worth it</a></p>
	{/snippet}
</Explainer>

<style>
	.views {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.75rem;
		text-align: center;
	}
	svg {
		display: block;
		width: 100%;
	}
	.views p {
		margin-top: 0.5rem;
		line-height: 1.3;
	}
	ul {
		margin: 0 0 0.75rem;
		padding-left: 1.1rem;
	}
	li + li {
		margin-top: 0.35rem;
	}
</style>
