<script lang="ts">
	import type { Map as MapView } from 'maplibre-gl';
	import { onMount } from 'svelte';
	import { overlaySource, overlayTiles, type RegionDarkness } from '#lib/map/darkness.ts';
	import { openFreeMap } from '#lib/map/openfreemap.ts';
	import { mapStyle } from '#lib/map/style.ts';
	import GlowCaption from './GlowCaption.svelte';

	/** A region's darkness record, the address of its overlay file, and the region's name. */
	let { darkness, url, name }: { darkness: RegionDarkness; url: string; name: string } = $props();

	let box: HTMLElement;
	let phase = $state<'loading' | 'ready' | 'failed'>('loading');

	onMount(() => {
		let closed = false;
		let map: MapView | null = null;
		let library: typeof import('maplibre-gl') | null = null;
		void (async () => {
			try {
				const key = `${name.toLowerCase()}-darkness`;
				const [loaded, worker, tiles] = await Promise.all([
					import('maplibre-gl'),
					import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
					overlayTiles(url, key),
					import('maplibre-gl/dist/maplibre-gl.css')
				]);
				if (closed) return;
				library = loaded;
				loaded.addProtocol('pmtiles', tiles);
				loaded.setWorkerUrl(worker.default);
				const { west, south, east, north } = darkness.overlay.bounds;
				map = new loaded.Map({
					container: box,
					style: mapStyle(openFreeMap, overlaySource(darkness, key)),
					bounds: [west, south, east, north],
					maxBounds: [west, south, east, north],
					renderWorldCopies: false,
					maxZoom: 13,
					dragRotate: false,
					pitchWithRotate: false,
					touchPitch: false,
					attributionControl: false
				});
				map.touchZoomRotate.disableRotation();
				map.addControl(new loaded.NavigationControl({ showCompass: false }), 'top-right');
				map.once('styledata', () => (phase = 'ready'));
			} catch {
				phase = 'failed';
			}
		})();
		return () => {
			closed = true;
			map?.remove();
			library?.removeProtocol('pmtiles');
		};
	});
</script>

<div class="map stays-light" role="region" aria-label="Map of town light around {name}">
	<div class="box" bind:this={box}></div>
	{#if phase !== 'ready'}
		<p role="status">{phase === 'loading' ? 'Opening the map…' : 'The map did not open.'}</p>
	{/if}
	<p class="credit">
		<a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from
		<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
	</p>
</div>

<section>
	<GlowCaption dataYear={darkness.overlay.dataYear} />
	<p class="quiet">
		Growth since {darkness.change.fromYear}: {darkness.change.note}
	</p>
</section>

<style>
	.map {
		position: relative;
		height: min(70vh, 44rem);
		background: var(--ground);
	}
	.box {
		position: absolute;
		inset: 0;
	}
	[role='status'] {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		color: var(--quiet);
	}
	.credit {
		position: absolute;
		right: 0;
		bottom: 0;
		padding: 0.15rem 0.5rem;
		background: rgb(255 255 255 / 0.8);
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	.credit a {
		color: inherit;
	}
	/* Zoom buttons: white, lifted off the map by a shadow, as on everyday street maps. */
	.box :global(.maplibregl-ctrl-group) {
		border-radius: var(--radius-s);
		overflow: hidden;
		background: var(--raised);
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.28);
	}
	.box :global(.maplibregl-ctrl-group button) {
		width: 2.75rem;
		height: 2.75rem;
	}
	section {
		max-width: 46rem;
		margin-top: 1rem;
	}
	.quiet {
		margin-top: 0.75rem;
		color: var(--quiet);
	}
</style>
