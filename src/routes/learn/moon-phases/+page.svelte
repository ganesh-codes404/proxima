<script lang="ts">
	import { litAt, moonPhases } from '#lib/coming-up/calendar.ts';
	import { eventName } from '#lib/coming-up/words.ts';
	import { indiaDate } from '#lib/core/night.ts';
	import Explainer from '#lib/learn/Explainer.svelte';
	import { fullDate } from '#lib/tonight/words.ts';
	import { litPath } from '#lib/ui/moon.ts';
	import { place } from '#lib/ui/place.svelte.ts';

	const CYCLE = 29.5;
	/** Days since new Moon, worked out from how lit the Moon is and whether it is growing. */
	const todayAge = $derived.by(() => {
		if (!place.now) return null;
		const lit = litAt(place.now);
		const growing = litAt(new Date(place.now.getTime() + 3_600_000)) > lit;
		const turn = Math.acos(1 - 2 * Math.min(1, Math.max(0, lit))) / (2 * Math.PI);
		return (growing ? turn : 1 - turn) * CYCLE;
	});
	let chosen = $state<number | null>(null);
	const age = $derived(chosen ?? todayAge ?? 5);
	const turn = $derived((age / CYCLE) * 2 * Math.PI);
	const lit = $derived((1 - Math.cos(turn)) / 2);
	const growing = $derived(age < CYCLE / 2);

	const name = $derived.by(() => {
		if (lit < 0.02) return 'New Moon';
		if (lit > 0.98) return 'Full Moon';
		if (Math.abs(lit - 0.5) < 0.06) return growing ? 'Half Moon, growing' : 'Half Moon, shrinking';
		return `${lit < 0.5 ? 'Crescent' : 'More than half lit'}, ${growing ? 'growing' : 'shrinking'}`;
	});
	const whenUp = $derived.by(() => {
		if (lit < 0.02) return 'It is in the daytime sky, near the Sun, and cannot be seen.';
		if (lit > 0.98) return 'It rises around sunset and is up all night.';
		return growing ? 'Look for it in the evening.' : 'Look for it late at night or before dawn.';
	});
	// The Sun is off to the right, and the Moon goes round anticlockwise as seen from above the north pole.
	const spot = $derived({ x: 150 + 95 * Math.cos(turn), y: 120 - 95 * Math.sin(turn) });

	const phases = $derived(
		place.now
			? moonPhases(place.now, new Date(place.now.getTime() + 31 * 86_400_000)).filter(({ phase }) => phase === 'new' || phase === 'full').slice(0, 2)
			: []
	);
</script>

<Explainer
	slug="moon-phases"
	nextTitle="See it for yourself"
	sources={[{ text: 'NASA on Moon phases', url: 'https://science.nasa.gov/moon/moon-phases/' }]}
>
	{#snippet figure()}
		<div class="views">
			<div>
				<svg viewBox="-120 -120 240 240" role="img" aria-label="The Moon as seen from India: {name}, {Math.round(lit * 100)}% lit">
					<circle r="80" fill="#202a4e" />
					<path d={litPath(80, lit)} fill="#f4efe4" transform={growing ? undefined : 'scale(-1 1)'} />
				</svg>
				<p>From Earth</p>
			</div>
			<div>
				<svg viewBox="0 0 300 240" role="img" aria-label="From above: the Moon circles Earth, and the half facing the Sun is always lit.">
					<circle cx="150" cy="120" r="95" fill="none" stroke="#b3bbd3" stroke-dasharray="3 6" />
					{#each [60, 120, 180] as y (y)}<path d="M296 {y}h-26m7 -5l-7 5l7 5" fill="none" stroke="#ffe7b0" stroke-width="2" />{/each}
					<circle cx="150" cy="120" r="20" fill="#24376f" /><path d="M150 100a20 20 0 0 1 0 40z" fill="#6d8fd8" />
					<g transform="translate({spot.x} {spot.y})"><circle r="13" fill="#3a466f" /><path d="M0 -13a13 13 0 0 1 0 26z" fill="#f4efe4" /></g>
				</svg>
				<p>From above, with sunlight from the right</p>
			</div>
		</div>
		<label>
			<span>{name}. <span class="quiet">{whenUp}</span></span>
			<input
				type="range"
				min="0"
				max={CYCLE}
				step="0.5"
				value={age}
				oninput={(event) => (chosen = Number(event.currentTarget.value))}
				aria-label="Move through the Moon's month"
				aria-valuetext="Day {Math.round(age)}. {name}"
			/>
		</label>
		<p class="quiet">
			{chosen === null && todayAge !== null ? 'This is the Moon right now. Drag to move through its month.' : 'Distances and sizes are not to scale.'}
		</p>
	{/snippet}

	<p>The Moon makes no light of its own. The Sun always lights one half of it, just as it lights one half of Earth.</p>
	<p>
		The Moon circles us about once a month. As it goes round, we see its sunlit half from different sides. When that half faces us, the Moon is full.
		When it faces away, the Moon is new and we cannot see it. The whole cycle takes about 29 and a half days.
	</p>
	<p>
		Earth's shadow has nothing to do with it. That only happens during an eclipse of the Moon, which takes a few hours. The dark part you see on
		other nights is simply the Moon's own night side.
	</p>
	<h2>Why it matters for stargazing</h2>
	<p>
		A bright Moon is lovely to look at, but it lights up the whole sky and hides faint stars. For the Milky Way or a meteor shower, pick a night near
		new Moon. To see craters, pick a half Moon, when long shadows make them stand out.
	</p>

	{#snippet next()}
		{#each phases as phase (phase.phase)}
			<p>Next {eventName(phase).replace('New', 'new').replace('Full', 'full')}: <strong>{fullDate(indiaDate(phase.time))}</strong>.</p>
		{/each}
		<p><a href="/coming-up">See every night's Moon for a year</a></p>
	{/snippet}
</Explainer>

<style>
	.views {
		display: grid;
		grid-template-columns: 4fr 5fr;
		align-items: end;
		gap: 1rem;
		text-align: center;
	}
	svg {
		display: block;
		width: 100%;
		max-height: 16rem;
	}
	.views p {
		line-height: 1.3;
	}
	label {
		display: block;
		min-height: 6.4rem;
		margin-top: 1.25rem;
	}
	input {
		display: block;
		width: 100%;
		height: 2.75rem;
		margin: 0;
		accent-color: var(--amber);
	}
</style>
