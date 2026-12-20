<script lang="ts">
	import disc from '#content/art/moon-disc.webp';
	import { litPath } from './moon.ts';

	/** The near side of the real Moon with the right share of it lit, as seen from India in the evening. */
	let { lit, growing, label }: { lit: number; growing: boolean; label?: string } = $props();
</script>

<svg viewBox="-10 -10 20 20" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
	<image href={disc} x="-9" y="-9" width="18" height="18" />
	{#if lit < 0.985}<path d={litPath(9.2, 1 - lit)} fill="#101114" fill-opacity="0.9" transform={growing ? 'scale(-1 1)' : undefined} />{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
	}
	image {
		filter: brightness(1.15);
	}
</style>
