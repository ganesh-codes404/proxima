<script lang="ts">
	import type { HourWeather, Night } from '#lib/core/contracts.ts';
	import { clock, hazeWord } from '#lib/tonight/words.ts';

	type Props = { night: Night; time: Date; weather: HourWeather[]; onchange: (time: Date) => void };
	let { night, time, weather, onchange }: Props = $props();

	const STEP = 600_000;
	const from = $derived(Math.ceil(night.sunset!.getTime() / STEP) * STEP);
	const until = $derived(Math.floor(night.sunrise!.getTime() / STEP) * STEP);
	const hourAt = (at: number) => weather.find((hour) => Date.parse(hour.time) <= at && at < Date.parse(hour.time) + 3_600_000);

	const now = $derived(hourAt(time.getTime()));
	const reading = $derived(
		now
			? [
					`${now.cloudPct}% cloud`,
					now.rainChancePct > 0 ? `${now.rainChancePct}% chance of rain` : 'no rain expected',
					...(now.haze === null ? [] : [hazeWord(now.haze).toLowerCase()])
				].join(', ')
			: 'No forecast for this hour'
	);

	// The strip behind the slider shows cloud through the night. Paler means cloudier.
	const strip = $derived.by(() => {
		const stops: string[] = [];
		for (let at = from; at <= until; at += 1_800_000) {
			const hour = hourAt(at);
			if (!hour) return null;
			stops.push(`color-mix(in oklab, #202b55, #c3cae0 ${hour.cloudPct}%) ${(((at - from) / (until - from)) * 100).toFixed(1)}%`);
		}
		return `linear-gradient(to right, ${stops.join(',')})`;
	});
</script>

<div class="slider">
	<p class="reading"><strong>{clock(time)}</strong> {reading}</p>
	<input
		type="range"
		min={from}
		max={until}
		step={STEP}
		value={Math.min(until, Math.max(from, time.getTime()))}
		oninput={(event) => onchange(new Date(Number(event.currentTarget.value)))}
		aria-label="Time of night"
		aria-valuetext="{clock(time)}, {reading}"
		style:--strip={strip ?? '#202b55'}
	/>
	<p class="ends">
		<span>Sunset {clock(night.sunset!)}</span>
		{#if strip}<span>Paler means more cloud</span>{/if}
		<span>Sunrise {clock(night.sunrise!)}</span>
	</p>
</div>

<style>
	.reading strong {
		display: inline-block;
		min-width: 5.2rem;
		font-size: 1.25rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	input {
		display: block;
		width: 100%;
		height: 2.75rem;
		margin: 0;
		background: none;
		appearance: none;
		-webkit-appearance: none;
		cursor: pointer;
	}
	input::-webkit-slider-runnable-track {
		height: 0.75rem;
		border-radius: 1rem;
		background: var(--strip);
		box-shadow: inset 0 0 0 1px rgb(179 187 211 / 0.35);
	}
	input::-moz-range-track {
		height: 0.75rem;
		border-radius: 1rem;
		background: var(--strip);
		box-shadow: inset 0 0 0 1px rgb(179 187 211 / 0.35);
	}
	input::-webkit-slider-thumb {
		width: 1.75rem;
		height: 1.75rem;
		margin-top: -0.5rem;
		border: 4px solid var(--ground);
		border-radius: 50%;
		background: var(--amber);
		appearance: none;
		-webkit-appearance: none;
	}
	input::-moz-range-thumb {
		width: 1.25rem;
		height: 1.25rem;
		border: 4px solid var(--ground);
		border-radius: 50%;
		background: var(--amber);
	}
	.ends {
		display: flex;
		justify-content: space-between;
		gap: 0.75rem;
		color: var(--quiet);
		font-size: 0.875rem;
		line-height: 1.3;
	}
	.ends span:nth-child(2):not(:last-child) {
		text-align: center;
	}
	.ends span:last-child {
		text-align: right;
	}
</style>
