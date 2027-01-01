<script lang="ts">
	import type { GeoJSONSource, Map as MapView, Marker } from 'maplibre-gl';
	import { onMount } from 'svelte';
	import type { BoundingBox, GeoPoint, Origin } from '#lib/core/contracts.ts';
	import { overlaySource, overlayTiles, type RegionDarkness } from '#lib/map/darkness.ts';
	import { openFreeMap } from '#lib/map/openfreemap.ts';
	import { areasData, areasSource, planLayers, routeData, routeSource, zoneLabels, zoneLabelsSource, zonesSource, type AreaBox } from '#lib/map/plan.ts';
	import { mapStyle } from '#lib/map/style.ts';
	import type { Pin } from '#lib/places/near.ts';
	import type { Zones } from '#lib/regions/travel.ts';

	type Props = {
		regionId: string;
		/** The region's map box. The map never shows anything outside it, so no border is ever on screen. */
		bounds: BoundingBox;
		darkness: RegionDarkness;
		overlayUrl: string;
		origin: Origin | null;
		zones: Zones;
		pins: Pin[];
		route: GeoPoint[] | null;
		chosen: string | null;
		onchoose: (ids: string[]) => void;
		/** The darkest areas in the list, each with its letter and middle. */
		areas?: (AreaBox & { at: GeoPoint; name: string })[];
		/** The person's own spot. */
		spot?: GeoPoint | null;
		/** While true, a tap on the map chooses the person's spot. */
		picking?: boolean;
		onpick?: (at: GeoPoint) => void;
	};
	let { regionId, bounds, darkness, overlayUrl, origin, zones, pins, route, chosen, onchoose, areas = [], spot = null, picking = false, onpick }: Props = $props();

	let box: HTMLElement;
	let library: typeof import('maplibre-gl') | null = null;
	let map = $state.raw<MapView | null>(null);
	let phase = $state<'loading' | 'ready' | 'failed'>('loading');
	// Read by the map's own click handler, which outlives any one value of the prop.
	let pickingNow = false;
	$effect(() => {
		pickingNow = picking;
		map?.getCanvas().style.setProperty('cursor', picking ? 'crosshair' : '');
	});

	onMount(() => {
		let closed = false;
		let added: string | null = null;
		void (async () => {
			try {
				// Over 250 KB, so it is fetched only here, after the choices are already on screen.
				const key = `${regionId}-darkness`;
				const [loaded, worker, tiles] = await Promise.all([
					import('maplibre-gl'),
					import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
					overlayTiles(overlayUrl, key),
					import('maplibre-gl/dist/maplibre-gl.css')
				]);
				if (closed) return;
				library = loaded;
				loaded.addProtocol('pmtiles', tiles);
				added = 'pmtiles';
				loaded.setWorkerUrl(worker.default);
				const { west, south, east, north } = bounds;
				const view = new loaded.Map({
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
				view.touchZoomRotate.disableRotation();
				view.addControl(new loaded.NavigationControl({ showCompass: false }), 'top-right');
				// The lines, places and overlay come from Cosmos, so the map is useful even if the roads never load.
				view.once('styledata', () => {
					view.addSource('zones', zonesSource(zones));
					view.addSource('zone-labels', zoneLabelsSource(zones));
					view.addSource('areas', areasSource(areas));
					view.addSource('route', routeSource(route));
					for (const layer of planLayers()) view.addLayer(layer);
					view.on('moveend', () => relabel(view));
					view.on('click', ({ lngLat }) => {
						if (pickingNow) onpick?.({ lat: lngLat.lat, lon: lngLat.lng });
					});
					phase = 'ready';
					map = view;
				});
			} catch {
				phase = 'failed';
			}
		})();
		return () => {
			closed = true;
			map?.remove();
			if (added) library?.removeProtocol(added);
		};
	});

	const extend = (box: [number, number, number, number], { lat, lon }: GeoPoint): [number, number, number, number] => [
		Math.min(box[0], lon),
		Math.min(box[1], lat),
		Math.max(box[2], lon),
		Math.max(box[3], lat)
	];
	const padding = () => (box.clientWidth < 480 ? 24 : 56);

	/**
	 * A point is on screen if its label fits above it without going off the top or under the zoom buttons. The map
	 * cannot leave the region's box, so on a short, wide map the longest line can run off the top: its label then
	 * moves down to the highest point still in view.
	 */
	function onScreen(view: MapView): (point: [number, number]) => boolean {
		const { clientWidth: width, clientHeight: height } = box;
		const top = box.getBoundingClientRect();
		const buttons = box.querySelector('.maplibregl-ctrl-top-right')?.getBoundingClientRect();
		return ([lon, lat]) => {
			const { x, y } = view.project([lon, lat]);
			if (x < 24 || x > width - 24 || y < 26 || y > height - 24) return false;
			return !buttons || x < buttons.left - top.left - 24 || y > buttons.bottom - top.top + 22;
		};
	}
	const relabel = (view: MapView) => (view.getSource('zone-labels') as GeoJSONSource | undefined)?.setData(zoneLabels(zones, onScreen(view)));

	// The reachable areas follow the starting point and the way of travelling. Frame them when they change.
	$effect(() => {
		if (!map) return;
		(map.getSource('zones') as GeoJSONSource | undefined)?.setData(zones);
		let frame: [number, number, number, number] | null = origin ? [origin.at.lon, origin.at.lat, origin.at.lon, origin.at.lat] : null;
		for (const feature of zones.features) {
			for (const piece of feature.geometry.coordinates) for (const [lon, lat] of piece[0]!) frame = extend(frame ?? [lon, lat, lon, lat], { lat, lon });
		}
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (frame) map.fitBounds(frame, { padding: padding(), maxZoom: 10, animate: !still });
		relabel(map);
	});

	$effect(() => {
		if (!map) return;
		(map.getSource('route') as GeoJSONSource | undefined)?.setData(routeData(route));
		if (!route?.length) return;
		const frame = route.reduce(extend, [route[0]!.lon, route[0]!.lat, route[0]!.lon, route[0]!.lat] as [number, number, number, number]);
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		map.fitBounds(frame, { padding: padding(), maxZoom: 11, animate: !still });
	});

	$effect(() => {
		if (!map || !library || !origin) return;
		const dot = Object.assign(document.createElement('div'), { className: 'start' });
		dot.setAttribute('aria-hidden', 'true');
		const marker = new library.Marker({ element: dot }).setLngLat([origin.at.lon, origin.at.lat]).addTo(map);
		return () => void marker.remove();
	});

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
			button.setAttribute('aria-label', `${names.join(' and ')}. Show in the list`);
			return new library!.Marker({ element: button }).setLngLat([at.lon, at.lat]).addTo(view);
		});
		return () => markers.forEach((marker) => marker.remove());
	});

	// The dark areas: dashed squares, and a letter in an outlined box at each middle, never a filled pin.
	$effect(() => {
		if (!map || !library) return;
		const view = map;
		(view.getSource('areas') as GeoJSONSource | undefined)?.setData(areasData(areas));
		const markers: Marker[] = areas.map(({ id, label, at, name }) => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'pin area';
			button.dataset.ids = id;
			button.append(Object.assign(document.createElement('span'), { textContent: label }));
			button.addEventListener('click', (event) => {
				event.stopPropagation();
				onchoose([id]);
			});
			button.setAttribute('aria-label', `Area ${label}, ${name.toLowerCase()}. Show in the list`);
			return new library!.Marker({ element: button }).setLngLat([at.lon, at.lat]).addTo(view);
		});
		return () => markers.forEach((marker) => marker.remove());
	});

	$effect(() => {
		if (!map || !library || !spot) return;
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'pin spot';
		button.dataset.ids = 'spot';
		button.append(Object.assign(document.createElement('span'), { textContent: 'Your spot' }));
		button.addEventListener('click', (event) => {
			event.stopPropagation();
			onchoose(['spot']);
		});
		button.setAttribute('aria-label', 'Your spot. Show in the list');
		const marker = new library.Marker({ element: button }).setLngLat([spot.lon, spot.lat]).addTo(map);
		return () => void marker.remove();
	});

	$effect(() => {
		const isChosen = (ids: string) => chosen !== null && ids.split(' ').includes(chosen);
		void pins;
		void areas;
		void spot;
		if (map) for (const pin of box.querySelectorAll<HTMLElement>('.pin')) pin.classList.toggle('chosen', isChosen(pin.dataset.ids!));
	});
</script>

<div class="map stays-light" role="region" aria-label={origin ? `Map of trips from ${origin.name}` : 'Map of the region'}>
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
	.box :global(.maplibregl-ctrl-group button:focus-visible) {
		outline: 2px solid var(--accent-ink);
		outline-offset: -2px;
		box-shadow: none;
	}
	.box :global(.start) {
		width: 1.1rem;
		height: 1.1rem;
		border: 3px solid var(--text);
		border-radius: 50%;
		background: var(--ground);
		box-shadow: 0 0 0 2px var(--ground), 0 1px 4px rgb(0 0 0 / 0.35);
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
	.box :global(.pin.area span) {
		border: 2px dashed var(--text);
		border-radius: 6px;
		background: var(--ground);
		color: var(--text);
	}
	.box :global(.pin.spot span) {
		border-radius: 1rem;
		background: var(--text);
		color: var(--ground);
		font-family: var(--body);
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
