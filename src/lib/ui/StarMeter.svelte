<script lang="ts">
	// How many of the stars a truly dark sky shows you would see, out of ten, from the planner's darkness range for
	// that night (docs/PLANNING_ENGINE.md section 4). Lit stars are the low end, outlined ones run up to the high end,
	// so a wide range looks uncertain. Unknown darkness shows no stars at all, never a guess.

	type Props = {
		/** 0 to 1, the share of a truly dark sky's stars, with the Moon counted. */
		range: [number, number];
		known: boolean;
	};
	let { range, known }: Props = $props();

	const low = $derived(Math.max(0, Math.min(10, Math.round(range[0] * 10))));
	const high = $derived(Math.max(low, Math.min(10, Math.round(range[1] * 10))));
	const words = $derived(
		!known
			? 'How dark it is there is not known'
			: low === high
				? `About ${low} in 10 of the stars a truly dark sky shows`
				: `About ${low} to ${high} in 10 of the stars a truly dark sky shows`
	);
	const STAR = 'M8 0.6l1.7 5.7L15.4 8l-5.7 1.7L8 15.4 6.3 9.7 0.6 8l5.7-1.7z';
</script>

<div class="meter">
	<svg viewBox="0 0 170 16" aria-hidden="true">
		{#each Array.from({ length: 10 }, (_, i) => i) as i (i)}
			<path d={STAR} transform="translate({i * 17} 0)" class={!known ? 'none' : i < low ? 'lit' : i < high ? 'maybe' : 'none'} />
		{/each}
	</svg>
	<p>{words}</p>
</div>

<style>
	.meter {
		display: grid;
		gap: 0.35rem;
	}
	svg {
		width: min(100%, 13rem);
		overflow: visible;
	}
	path {
		stroke-width: 1;
		stroke-linejoin: round;
	}
	.lit {
		fill: #fff;
		filter: drop-shadow(0 0 3px rgb(166 140 255 / 0.9));
	}
	.maybe {
		fill: none;
		stroke: rgb(242 239 230 / 0.75);
	}
	.none {
		fill: none;
		stroke: rgb(242 239 230 / 0.2);
	}
	p {
		color: var(--quiet);
		font-size: 0.875rem;
		line-height: 1.35;
	}
</style>
