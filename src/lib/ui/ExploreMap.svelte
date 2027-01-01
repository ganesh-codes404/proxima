<script lang="ts">
	import type { Map as MapView, Marker } from 'maplibre-gl';
	import { onMount } from 'svelte';
	import glowUrl from '#content/sky-glow-wide.png';
	import type { GeoPoint } from '#lib/core/contracts.ts';
	import { openFreeMap } from '#lib/map/openfreemap.ts';
	import { EXPLORE_MASK, EXPLORE_VIEW, STATES_GLOW } from '#lib/map/region.ts';
	import { repaintedPicture } from '#lib/map/repaint.ts';
	import { exploreStyle, glowPicture } from '#lib/map/style.ts';
	import type { Place } from '#lib/places/catalogue.ts';

	// The places on a map of the six states, over the glow of town light when it is switched on. Each place is a
	// button; choosing one picks it out in the list. The roads and names come from OpenFreeMap; the places and the
	// glow come from Cosmos, so the map is still useful if the roads never load.
	type Props = { places: Place[]; selected: string | null; onselect: (id: string) => void; start: GeoPoint; glow: boolean };
	let { places, selected, onselect, start, glow }: Props = $props();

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
				const { west, south, east, north } = EXPLORE_VIEW;
				const view = new loaded.Map({
					container: box,
					style: exploreStyle(openFreeMap, glowPicture(picture, STATES_GLOW), EXPLORE_MASK),
					bounds: frame(),
					fitBoundsOptions: { padding: 48, maxZoom: 9 },
					maxBounds: [west, south, east, north],
					renderWorldCopies: false,
					maxZoom: 13,
					dragRotate: false,
					pitchWithRotate: false,
					touchPitch: false,
					attributionControl: false
				});
				view.touchZoomRotate.disableRotation();
				view.addControl(new loaded.NavigationControl({ showCompass: false }), 'top-right');
				view.once('styledata', () => {
					phase = 'ready';
					view.setLayoutProperty('glow', 'visibility', glow ? 'visible' : 'none');
				});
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

	/** The places shown, and where the person starts, with a little room. */
	function frame(): [number, number, number, number] {
		const points = [...places.map(({ at }) => at), start];
		const lats = points.map(({ lat }) => lat);
		const lons = points.map(({ lon }) => lon);
		const { west, south, east, north } = EXPLORE_VIEW;
		return [Math.max(west, Math.min(...lons) - 0.2), Math.max(south, Math.min(...lats) - 0.2), Math.min(east, Math.max(...lons) + 0.2), Math.min(north, Math.max(...lats) + 0.2)];
	}

	// The glow of town light: on or off, as chosen.
	$effect(() => {
		const on = glow;
		if (map && phase === 'ready') map.setLayoutProperty('glow', 'visibility', on ? 'visible' : 'none');
	});

	// Places, as buttons. Redrawn when the list changes, and the map moves to hold them.
	$effect(() => {
		if (!map || !library) return;
		const view = map;
		const markers: Marker[] = places.map((place) => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = `pin ${place.level}`;
			button.dataset.id = place.id;
			button.setAttribute('aria-label', `${place.name}. Show in the list`);
			button.addEventListener('click', () => onselect(place.id));
			return new library!.Marker({ element: button }).setLngLat([place.at.lon, place.at.lat]).addTo(view);
		});
		const here = document.createElement('span');
		here.className = 'start';
		here.setAttribute('aria-hidden', 'true');
		markers.push(new library.Marker({ element: here }).setLngLat([start.lon, start.lat]).addTo(view));
		if (places.length) view.fitBounds(frame(), { padding: 48, maxZoom: 9, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600 });
		return () => markers.forEach((marker) => marker.remove());
	});

	$effect(() => {
		const id = selected;
		void places;
		if (!map) return;
		for (const pin of box.querySelectorAll<HTMLElement>('.pin')) pin.classList.toggle('chosen', pin.dataset.id === id);
		const place = places.find((p) => p.id === id);
		if (place) map.easeTo({ center: [place.at.lon, place.at.lat], duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500 });
	});
</script>

<div class="map stays-light" role="region" aria-label="Map of dark places">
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
		min-height: 18rem;
		overflow: hidden;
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
		bottom: 0;
		padding: 0.15rem 0.5rem;
		border-top-left-radius: var(--radius-s);
		background: rgb(255 255 255 / 0.8);
		color: var(--quiet);
		font-size: var(--type-caption-1);
	}
	.credit a {
		color: inherit;
	}
	/* Zoom buttons: white, lifted off the map by a shadow, as on everyday street maps. */
	.box :global(.maplibregl-ctrl-group) {
		overflow: hidden;
		border-radius: var(--radius-s);
		background: var(--raised);
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.28);
	}
	.box :global(.maplibregl-ctrl-group button) {
		width: 2.5rem;
		height: 2.5rem;
	}
	.box :global(.maplibregl-ctrl-group button + button) {
		border-top-color: var(--line);
	}
	/* A place: a round dot with a white edge, deeper blue the darker its sky. Its touch area is larger than it looks. */
	.box :global(.pin) {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.box :global(.pin::before) {
		content: '';
		width: 0.75rem;
		height: 0.75rem;
		border: 2px solid #ffffff;
		border-radius: 50%;
		background: var(--quiet);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.35);
		transition: scale 0.25s var(--spring);
	}
	.box :global(.pin.excellent::before) {
		background: var(--accent);
	}
	.box :global(.pin.good::before) {
		background: #5f84cc;
	}
	.box :global(.pin:hover::before),
	.box :global(.pin:focus-visible::before) {
		scale: 1.3;
	}
	.box :global(.pin.chosen) {
		z-index: 2;
	}
	.box :global(.pin.chosen::before) {
		width: 1.2rem;
		height: 1.2rem;
		border-width: 3px;
		background: var(--text);
		box-shadow: 0 0 0 4px rgb(11 19 36 / 0.18), 0 2px 5px rgb(0 0 0 / 0.35);
	}
	/* Where the person starts: a ring, so it is never mistaken for a place. */
	.box :global(.start) {
		display: block;
		width: 1rem;
		height: 1rem;
		border: 3.5px solid var(--text);
		border-radius: 50%;
		background: #ffffff;
		box-shadow: 0 0 0 2px #ffffff, 0 1px 4px rgb(0 0 0 / 0.35);
	}
</style>
