<script lang="ts">
	import type { SpotHorizon } from '#lib/spot/horizon.ts';

	// The land all the way round a spot, as one strip from north through east, south and west back to north. Heights
	// are drawn four times taller than widths, or low hills would not show. Marks show where the Sun sets and rises
	// and where the Milky Way's centre stands.

	type Mark = { azimuth: number; label: string; kind: 'sun' | 'core' };
	let { horizon, marks = [] }: { horizon: SpotHorizon; marks?: Mark[] } = $props();

	const WIDTH = 720;
	const HEIGHT = 120;
	const top = $derived(Math.max(8, Math.ceil(horizon.highest.degrees + 2)));
	const low = -2;
	const y = (degrees: number) => HEIGHT - ((Math.max(low, Math.min(top, degrees)) - low) / (top - low)) * HEIGHT;
	const land = $derived(
		`0,${HEIGHT} ${[...horizon.degrees, horizon.degrees[0]!].map((d, i) => `${(i * WIDTH) / 360},${y(d).toFixed(1)}`).join(' ')} ${WIDTH},${HEIGHT}`
	);
	const compass = [
		{ at: 0, name: 'N' },
		{ at: 90, name: 'E' },
		{ at: 180, name: 'S' },
		{ at: 270, name: 'W' },
		{ at: 360, name: 'N' }
	];
</script>

<figure class="horizon stays-dark">
	<svg viewBox="0 0 {WIDTH} {HEIGHT}" preserveAspectRatio="none" role="img" aria-label="The land around the spot, highest {horizon.highest.degrees.toFixed(1)} degrees">
		<line x1="0" x2={WIDTH} y1={y(0)} y2={y(0)} class="level" />
		{#each marks as mark (mark.label)}
			<line x1={(mark.azimuth * WIDTH) / 360} x2={(mark.azimuth * WIDTH) / 360} y1="0" y2={HEIGHT} class={['mark', mark.kind]} />
		{/each}
		<polygon points={land} class="land" />
	</svg>
	<div class="marks" aria-hidden="true">
		{#each marks as mark (mark.label)}<span class={mark.kind} style:left="{(mark.azimuth / 360) * 100}%">{mark.label}</span>{/each}
	</div>
	<div class="compass" aria-hidden="true">
		{#each compass as point (point.at)}<span style:left="{(point.at / 360) * 100}%">{point.name}</span>{/each}
	</div>
</figure>

<style>
	.horizon {
		position: relative;
		margin: 0;
		padding-top: 1.4rem;
	}
	svg {
		display: block;
		width: 100%;
		height: 7.5rem;
		border-radius: var(--radius-s);
		background: linear-gradient(#0b1020, #141b31);
	}
	.land {
		fill: #2a3350;
		stroke: #6f7ba3;
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	.level {
		stroke: rgb(244 245 255 / 0.18);
		stroke-dasharray: 4 4;
		vector-effect: non-scaling-stroke;
	}
	.mark {
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
	}
	.mark.sun {
		stroke: var(--sodium);
	}
	.mark.core {
		stroke: var(--highlight);
	}
	.marks,
	.compass {
		position: relative;
		height: 1.2rem;
		font-size: var(--type-caption-1);
	}
	.marks {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
	}
	.marks span,
	.compass span {
		position: absolute;
		translate: -50% 0;
		white-space: nowrap;
	}
	.marks span:first-child {
		translate: -50% 0;
	}
	.marks .sun {
		color: var(--sodium);
	}
	.marks .core {
		color: var(--highlight);
	}
	.compass {
		margin-top: 0.25rem;
		color: var(--quiet);
		font-family: var(--numbers);
	}
	.compass span:first-child {
		translate: 0 0;
	}
	.compass span:last-child {
		translate: -100% 0;
	}
</style>
