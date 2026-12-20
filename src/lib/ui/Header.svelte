<script lang="ts">
	import { rememberCity } from '#lib/towns.ts';
	import CityPicker from './CityPicker.svelte';
	import { place } from './place.svelte.ts';
</script>

<header>
	<a href="/" class="name">Cosmos</a>
	<CityPicker
		city={place.city}
		onchoose={(city) => {
			place.city = city;
			rememberCity(city);
		}}
	/>
</header>

<style>
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		width: 100%;
		max-width: 46rem;
		margin: 0 auto;
		padding: calc(0.4rem + env(safe-area-inset-top)) 1.25rem 0;
	}
	.name {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		color: var(--text);
		font-family: var(--display);
		font-size: 0.9375rem;
		font-stretch: 125%;
		font-weight: 800;
		letter-spacing: 0.06em;
		text-decoration: none;
		text-transform: uppercase;
	}
	@media (min-width: 48rem) {
		header {
			max-width: 80rem;
			padding-top: 0.75rem;
		}
	}
</style>
