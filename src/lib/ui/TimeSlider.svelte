<script lang="ts">
	import type { HourWeather, Night } from '#lib/core/contracts.ts';
	import { clock, hazeWord } from '#lib/tonight/words.ts';

	type Props = { night: Night; time: Date; weather: HourWeather[]; onchange: (time: Date) => void; playing: boolean; onplay: () => void };
	let { night, time, weather, onchange, playing, onplay }: Props = $props();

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
			stops.push(`color-mix(in oklab, #23252b, #c9cbd2 ${hour.cloudPct}%) ${(((at - from) / (until - from)) * 100).toFixed(1)}%`);
		}
		return `linear-gradient(to right, ${stops.join(',')})`;
	});
</script>

<div class="slider">
	<div class="top">
		<p class="reading"><strong>{clock(time)}</strong> <span>{reading}</span></p>
		<button type="button" class="play" aria-label={playing ? 'Stop' : 'Play the whole night'} onclick={onplay}>
			<svg viewBox="0 0 24 24" aria-hidden="true">{#if playing}<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />{:else}<path d="M7 4.5l12 7.5-12 7.5z" />{/if}</svg>
			<span>{playing ? 'Stop' : 'Play the night'}</span>
		</button>
	</div>
	<input
		type="range"
		min={from}
		max={until}
		step={STEP}
		value={Math.min(until, Math.max(from, time.getTime()))}
		oninput={(event) => onchange(new Date(Number(event.currentTarget.value)))}
		aria-label="Time of night"
		aria-valuetext="{clock(time)}, {reading}"
		style:--strip={strip ?? '#23252b'}
	/>
	<p class="ends">
		<span>Sunset {clock(night.sunset!)}</span>
		<span>Sunrise {clock(night.sunrise!)}</span>
	</p>
</div>

<style>
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.reading {
		display: grid;
		color: var(--quiet);
		font-size: 0.875rem;
		line-height: 1.35;
	}
	.reading strong {
		color: var(--text);
		font: 500 1.375rem/1.15 var(--numbers);
		font-variant-numeric: tabular-nums;
	}
	.play {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		padding: 0 1.3rem 0 0.8rem;
		border: 0;
		background: var(--accent);
		color: #fff;
		font: 600 0.875rem/1 var(--body);
		clip-path: polygon(0 0, calc(100% - 11px) 0, 100% 11px, 100% 100%, 0 100%);
	}
	.play svg {
		width: 1rem;
		fill: currentColor;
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
		touch-action: pan-y;
	}
	input::-webkit-slider-runnable-track {
		height: 0.5rem;
		background: var(--strip);
		box-shadow: 0 0 0 1px var(--line);
	}
	input::-moz-range-track {
		height: 0.5rem;
		background: var(--strip);
		box-shadow: 0 0 0 1px var(--line);
	}
	input::-webkit-slider-thumb {
		width: 1.35rem;
		height: 1.9rem;
		margin-top: -0.7rem;
		border: 4px solid var(--ground);
		border-radius: 0;
		background: var(--text);
		box-shadow: 0 0 0 1px var(--accent-ink);
		appearance: none;
		-webkit-appearance: none;
	}
	input::-moz-range-thumb {
		width: 0.85rem;
		height: 1.4rem;
		border: 4px solid var(--ground);
		border-radius: 0;
		background: var(--text);
		box-shadow: 0 0 0 1px var(--accent-ink);
	}
	.ends {
		display: flex;
		justify-content: space-between;
		gap: 0.75rem;
		color: var(--faint);
		font: 400 0.75rem/1.3 var(--numbers);
	}
</style>
