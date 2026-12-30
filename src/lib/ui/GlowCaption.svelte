<script lang="ts">
	import { GLOW_RAMP } from '#lib/map/glow.ts';

	/** The year the light stands for, from the overlay's own record. */
	let { dataYear }: { dataYear: number } = $props();

	const ramp = `linear-gradient(90deg, #070910, rgb(${GLOW_RAMP.from.join(' ')}) 25%, rgb(${GLOW_RAMP.to.join(' ')}))`;
</script>

<div class="caption">
	<div class="ramp" style:background={ramp} aria-hidden="true"></div>
	<div class="ends"><span>Darker sky</span><span>More town light</span></div>
	<p>
		Town light in the night sky in {dataYear}: the
		<a href="https://doi.org/10.5880/GFZ.1.4.2016.001">World Atlas of Artificial Night Sky Brightness</a>, modelled from satellite data of 2014
		(<a href="https://doi.org/10.1126/sciadv.1600377">Falchi and others</a>, <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>),
		raised by how much <a href="https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/products/VNP46A4">NASA's Black Marble</a> satellite light
		grew from 2014 to 2025. A second model, <a href="https://doi.org/10.5281/zenodo.23757708">Hotham's rule</a> (2026,
		<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>) run on the same 2025 light, puts most places about 3 times brighter; plans
		give both as a range. Satellites miss much of the blue light of white LEDs, so the sky may be brighter still.
	</p>
	<p>A dark area is not by itself a place to stop. Many are private land, forest or closed at night.</p>
</div>

<style>
	.ramp {
		height: 0.75rem;
		border: 1px solid var(--line);
	}
	.ends {
		display: flex;
		justify-content: space-between;
		margin-top: 0.25rem;
		color: var(--quiet);
	}
	p {
		margin-top: 0.75rem;
		color: var(--quiet);
	}
</style>
