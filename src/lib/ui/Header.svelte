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
		max-width: 44rem;
		margin: 0 auto;
		padding: 0.5rem 1.25rem 0;
	}
	.name {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		color: var(--text);
		font-family: var(--headline);
		font-size: 1.25rem;
		text-decoration: none;
	}
</style>
