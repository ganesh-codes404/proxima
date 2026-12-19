<script lang="ts">
	import { onMount } from 'svelte';
	import { cities } from '#content/cities.ts';
	import { tonight } from '#lib/sky/engine.ts';

	let cityId = $state('hyderabad');
	// Pages are built ahead of time, so the real time is only known once the page opens.
	let now = $state<Date | null>(null);

	const city = $derived(cities.find((c) => c.id === cityId)!);
	const sky = $derived(now && tonight(city.at, now));

	onMount(() => {
		now = new Date();
		const everyMinute = setInterval(() => (now = new Date()), 60_000);
		return () => clearInterval(everyMinute);
	});

	const india = { timeZone: 'Asia/Kolkata' } as const;
	const clock = (time: Date | null) =>
		time?.toLocaleTimeString('en-IN', { ...india, hour: 'numeric', minute: '2-digit' }) ?? 'Not tonight';
	const evening = (date: string) =>
		new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', {
			...india,
			weekday: 'long',
			day: 'numeric',
			month: 'long'
		});
</script>

<svelte:head>
	<title>Cosmos</title>
	<meta name="description" content="Tonight's Moon and darkness times for Hyderabad and Bengaluru." />
</svelte:head>

<main>
	<h1>Cosmos</h1>

	<fieldset>
		<legend>Your city</legend>
		{#each cities as option (option.id)}
			<label><input type="radio" name="city" bind:group={cityId} value={option.id} /> {option.name}</label>
		{/each}
	</fieldset>

	{#if sky}
		<section aria-live="polite">
			<h2>{city.name}, night of {evening(sky.date)}</h2>
			<p class="moon">The Moon is {Math.round(sky.moonLit * 100)}% lit.</p>
			<dl>
				<div><dt>Sunset</dt><dd>{clock(sky.sunset)}</dd></div>
				<div><dt>Fully dark from</dt><dd>{clock(sky.darkFrom)}</dd></div>
				<div><dt>Fully dark until</dt><dd>{clock(sky.darkUntil)}</dd></div>
				<div><dt>Sunrise</dt><dd>{clock(sky.sunrise)}</dd></div>
				<div><dt>Moon rises</dt><dd>{clock(sky.moonrise)}</dd></div>
				<div><dt>Moon sets</dt><dd>{clock(sky.moonset)}</dd></div>
			</dl>
			<p class="note">Calculated on your device. Cosmos does not know about tonight's clouds yet.</p>
		</section>
	{:else}
		<p>Working out tonight's sky…</p>
		<noscript><p>Cosmos calculates the sky in your browser, so it needs JavaScript.</p></noscript>
	{/if}
</main>

<style>
	:global(body) {
		margin: 0;
		background: #0b1226;
		color: #f4efe4;
		font: 1.0625rem/1.6 system-ui, sans-serif;
	}
	main {
		max-width: 34rem;
		margin: 0 auto;
		padding: 2rem 1.25rem;
	}
	h2 {
		margin: 2rem 0 0.5rem;
		font-size: 1.25rem;
	}
	fieldset {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.5rem;
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		padding: 0;
	}
	label {
		padding: 0.6rem 0;
	}
	input {
		accent-color: #f2b45a;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		padding: 0.6rem 0;
		border-bottom: 1px solid #2a3554;
	}
	dd {
		margin: 0;
		font-variant-numeric: tabular-nums;
	}
	.note {
		color: #b9c0d4;
	}
</style>
