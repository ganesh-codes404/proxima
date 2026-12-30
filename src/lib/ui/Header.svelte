<script lang="ts">
	import { rememberCity } from '#lib/towns.ts';
	import AppearanceMenu from './AppearanceMenu.svelte';
	import CityPicker from './CityPicker.svelte';
	import { place } from './place.svelte.ts';
</script>

<header>
	<a href="/" class="name">Cosmos</a>
	<div class="end">
		<CityPicker
			city={place.city}
			onchoose={(city) => {
				place.city = city;
				rememberCity(city);
			}}
		/>
		<AppearanceMenu />
	</div>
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
	.end {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.name {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		color: var(--text);
		font-family: var(--display);
		font-size: var(--type-subhead);
		font-weight: 600;
		letter-spacing: 0.28em;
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
