<script lang="ts">
	import type { Map as MapView, Marker } from 'maplibre-gl';
	import { onMount } from 'svelte';
	import glowUrl from '#content/sky-glow.png';
	import { openFreeMap } from '#lib/map/openfreemap.ts';
	import { REGION } from '#lib/map/region.ts';
	import { repaintedPicture } from '#lib/map/repaint.ts';
	import { glowPicture, mapStyle } from '#lib/map/style.ts';
	import type { Pin } from '#lib/places/near.ts';

	let { pins, chosen, onchoose }: { pins: Pin[]; chosen: string | null; onchoose: (ids: string[]) => void } = $props();

	let box: HTMLElement;
	let library: typeof import('maplibre-gl') | null = null;
	let map = $state.raw<MapView | null>(null);
	let phase = $state<'loading' | 'ready' | 'failed'>('loading');

	/** The glow picture in the map's colours, made on this page and let go with it. */
	let repainted: string | null = null;

	onMount(() => {
		let closed = false;
		void (async () => {
			try {
				// Over 250 KB, so it is fetched only here, after the list is already on screen.
				const [loaded, worker, , picture] = await Promise.all([
					import('maplibre-gl'),
					import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
					import('maplibre-gl/dist/maplibre-gl.css'),
					repaintedPicture(new URL(glowUrl, location.href).href)
				]);
				if (picture.startsWith('blob:')) repainted = picture;
				if (closed) {
					if (repainted) URL.revokeObjectURL(repainted);
					return;
				}
				library = loaded;
				loaded.setWorkerUrl(worker.default);
				const view = new loaded.Map({
					container: box,
					style: mapStyle(openFreeMap, glowPicture(picture, REGION)),
					bounds: frame(),
					fitBoundsOptions: { padding: { top: 48, right: 56, bottom: 84, left: 48 }, maxZoom: 9 },
					maxBounds: [REGION.west, REGION.south, REGION.east, REGION.north],
					renderWorldCopies: false,
					maxZoom: 13,
					dragRotate: false,
					pitchWithRotate: false,
					touchPitch: false,
					attributionControl: false
				});
				view.touchZoomRotate.disableRotation();
				view.addControl(new loaded.NavigationControl({ showCompass: false }), 'top-right');
				// The pins and the sky glow come from Cosmos, so the map is useful even if the roads never load.
				view.once('styledata', () => (phase = 'ready'));
				map = view;
			} catch {
				phase = 'failed';
			}
		})();
		return () => {
			closed = true;
			map?.remove();
			if (repainted) URL.revokeObjectURL(repainted);
		};
	});

	function frame(): [number, number, number, number] {
		const lats = pins.map(({ at }) => at.lat);
		const lons = pins.map(({ at }) => at.lon);
		return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
	}

	$effect(() => {
		if (!map || !library) return;
		const view = map;
		const markers: Marker[] = pins.map(({ at, ids, numbers, names }) => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'pin';
			button.dataset.ids = ids.join(' ');
			button.append(Object.assign(document.createElement('span'), { textContent: numbers.join(', ') }));
			button.addEventListener('click', () => onchoose(ids));
			const marker = new library!.Marker({ element: button }).setLngLat([at.lon, at.lat]).addTo(view);
			button.setAttribute('aria-label', `${names.join(' and ')}. Show in the list`);
			return marker;
		});
		return () => markers.forEach((marker) => marker.remove());
	});

	$effect(() => {
		const isChosen = (ids: string) => chosen !== null && ids.split(' ').includes(chosen);
		void pins;
		if (map) for (const pin of box.querySelectorAll<HTMLElement>('.pin')) pin.classList.toggle('chosen', isChosen(pin.dataset.ids!));
	});
</script>

<div class="map stays-light" role="region" aria-label="Map of places">
	<div class="box" bind:this={box}></div>
	{#if phase !== 'ready'}
		<p role="status">{phase === 'loading' ? 'Opening the map…' : 'The map did not open. The list has every place.'}</p>
	{/if}
	<p class="credit">
		<a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from
		<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
	</p>
</div>

<style>
	.map {
		position: relative;
		height: 100%;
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
		padding: 2rem;
		color: var(--quiet);
		text-align: center;
	}
	.credit {
		position: absolute;
		right: 0;
		bottom: var(--credit-up, 0);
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
	.box :global(.maplibregl-ctrl-group button + button) {
		border-top-color: var(--line);
	}
	.box :global(.pin) {
		display: grid;
		place-items: center;
		min-width: 2.75rem;
		min-height: 2.75rem;
		padding: 0;
		border: 0;
		background: none;
	}
	.box :global(.pin span) {
		min-width: 1.75rem;
		padding: 0.1rem 0.5rem;
		border: 2px solid #ffffff;
		border-radius: 8px;
		background: var(--accent);
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.3);
		color: var(--on-accent);
		font: 500 var(--type-subhead) / 1.5 var(--numbers);
		text-align: center;
	}
	.box :global(.pin.chosen) {
		z-index: 1;
	}
	.box :global(.pin.chosen span) {
		background: var(--text);
		color: var(--ground);
		outline: 3px solid var(--accent);
	}
</style>
