<script lang="ts">
	import type { Moment, NightReport, Sample } from '#lib/spot/report.ts';
	import { clock } from '#lib/tonight/words.ts';

	// The night at a glance, then moment by moment: how dark the sky is, when the Moon is up, the clouds, and when the
	// Milky Way's centre stands clear of the land, across the part of the night the person means to stay for.

	type Props = { report: NightReport; window: { from: Date; until: Date }; moments: Moment[] };
	let { report, window, moments }: Props = $props();

	const span = $derived(window.until.getTime() - window.from.getTime());
	const x = (time: Date) => Math.max(0, Math.min(100, ((time.getTime() - window.from.getTime()) / span) * 100));
	const inside = $derived(report.samples.filter((s) => s.time >= window.from && s.time <= window.until));
	const STEP = 10 * 60_000;

	/** Runs of samples where `on` holds, as left and width in percent, with the first sample of each run. */
	function runs(on: (s: Sample) => boolean): { left: number; width: number; first: Sample }[] {
		const found: { left: number; width: number; first: Sample }[] = [];
		let start: Sample | null = null;
		let last: Sample | null = null;
		const close = () => {
			if (start && last) found.push({ left: x(start.time), width: x(new Date(last.time.getTime() + STEP)) - x(start.time), first: start });
		};
		for (const s of inside) {
			if (on(s)) {
				start ??= s;
				last = s;
			} else {
				close();
				start = last = null;
			}
		}
		close();
		return found;
	}

	// The sky's colour follows the Sun: day, the three twilights, then night.
	const skyOf = (sun: number) => (sun > 0 ? 'day' : sun > -6 ? 'civil' : sun > -12 ? 'nautical' : sun > -18 ? 'astronomical' : 'night');
	// Neighbouring samples under the same sky drawn as one block, so no seams show between them.
	const sky = $derived(
		(['day', 'civil', 'nautical', 'astronomical', 'night'] as const).flatMap((kind) => runs((s) => skyOf(s.sun) === kind).map((run) => ({ ...run, kind })))
	);
	const moon = $derived(runs((s) => s.moon.altitude > 0));
	const core = $derived(runs((s) => s.dark && s.core.aboveLand >= 10));
	const cloud = $derived(inside.filter((s) => s.cloudPct !== null));
	// Whole hours, India time, fewer of them on a long night.
	const ticks = $derived.by(() => {
		const found: Date[] = [];
		const hour = 3_600_000;
		const offset = 5.5 * hour;
		const every = span > 9 * hour ? 3 : span > 5 * hour ? 2 : 1;
		const first = Math.ceil((window.from.getTime() + offset) / hour) * hour - offset;
		for (let t = first; t < window.until.getTime(); t += hour) {
			if (new Date(t + offset).getUTCHours() % every === 0) found.push(new Date(t));
		}
		return found;
	});
	const best = $derived(report.best && report.best.until > window.from && report.best.from < window.until ? report.best : null);
</script>

<figure class="timeline" aria-label="The night from {clock(window.from)} to {clock(window.until)}">
	<div class="lanes">
		<div class="lane">
			<span class="label">Sky</span>
			<div class="track stays-dark">
				{#each sky as part (part.kind + part.left)}<i class="sky {part.kind}" style:left="{part.left}%" style:width="{part.width}%"></i>{/each}
			</div>
		</div>
		<div class="lane">
			<span class="label">Moon</span>
			<div class="track stays-dark">
				{#each moon as run (run.left)}<i class="moon" style:left="{run.left}%" style:width="{run.width}%" style:opacity={0.3 + 0.7 * run.first.moon.lit}></i>{/each}
			</div>
		</div>
		<div class="lane">
			<span class="label">Cloud</span>
			<div class="track stays-dark">
				{#if cloud.length}
					{#each cloud as s (s.time.getTime())}<i class="cloud" style:left="{x(s.time)}%" style:width="{x(new Date(s.time.getTime() + STEP)) - x(s.time) + 0.2}%" style:opacity={(s.cloudPct ?? 0) / 100}></i>{/each}
				{:else}
					<span class="none"><span>No forecast for these hours</span></span>
				{/if}
			</div>
		</div>
		<div class="lane">
			<span class="label">Milky Way</span>
			<div class="track stays-dark">
				{#each core as run (run.left)}<i class="core" style:left="{run.left}%" style:width="{run.width}%"></i>{:else}<span class="none"><span>Its bright centre is not up</span></span>{/each}
			</div>
		</div>
		{#if best}
			<div class="best" style:left="calc(var(--gutter) + (100% - var(--gutter)) * {x(best.from) / 100})" style:width="calc((100% - var(--gutter)) * {(x(best.until) - x(best.from)) / 100})">
				<span>Best</span>
			</div>
		{/if}
	</div>
	<div class="ticks" aria-hidden="true">
		{#each ticks as tick (tick.getTime())}<span class={{ start: x(tick) < 8, end: x(tick) > 90 }} style:left="calc(var(--gutter) + (100% - var(--gutter)) * {x(tick) / 100})">{clock(tick)}</span>{/each}
	</div>
	<figcaption class="key">
		<span><i class="sky night"></i>Fully dark</span>
		<span><i class="sky nautical"></i>Twilight</span>
		<span><i class="stays-dark"><i class="moon"></i></i>Moon up, brighter when fuller</span>
		<span><i class="stays-dark"><i class="cloud" style:opacity="0.7"></i></i>Cloud forecast, more solid when thicker</span>
		<span><i class="stays-dark"><i class="core"></i></i>Milky Way’s centre clear of the land</span>
	</figcaption>
</figure>

<details class="fold steps">
	<summary>Step by step</summary>
	<div class="inside">
		<ol class="moments">
			{#each moments as moment (`${moment.kind}${moment.time.getTime()}${moment.title}`)}
				<li class={moment.kind}>
					<time datetime={moment.time.toISOString()}>{clock(moment.time)}</time>
					<div>
						<strong>{moment.title}</strong>
						<p>{moment.text}</p>
					</div>
				</li>
			{/each}
		</ol>
	</div>
</details>

<style>
	.timeline {
		--gutter: 5.5rem;
		margin: 0;
	}
	.lanes {
		position: relative;
		display: grid;
		gap: 0.4rem;
		margin-top: 0.9rem;
		padding: 0.5rem 0;
	}
	.lane {
		display: grid;
		grid-template-columns: var(--gutter) 1fr;
		align-items: center;
	}
	.label {
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	.track {
		position: relative;
		height: 1.25rem;
		border-radius: 4px;
		background: var(--raised);
		overflow: hidden;
	}
	.track i {
		position: absolute;
		top: 0;
		bottom: 0;
	}
	.none {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 1;
		color: var(--quiet);
		font-size: var(--type-caption-1);
	}
	.none span {
		padding: 0 0.5rem;
		background: var(--raised);
	}
	.sky.day {
		background: #46598f;
	}
	.sky.civil {
		background: #2d3a66;
	}
	.sky.nautical {
		background: #1c2547;
	}
	.sky.astronomical {
		background: #111731;
	}
	.sky.night {
		background: #020308;
	}
	.moon {
		background: var(--text);
		border-radius: 3px;
	}
	.cloud {
		background: var(--quiet);
	}
	.core {
		background: linear-gradient(90deg, color-mix(in srgb, var(--highlight) 55%, transparent), var(--highlight), color-mix(in srgb, var(--highlight) 55%, transparent));
		border-radius: 3px;
	}
	.best {
		position: absolute;
		top: 0;
		bottom: 0;
		border: 1.5px solid var(--cyan);
		border-radius: 6px;
		pointer-events: none;
	}
	.best span {
		position: absolute;
		top: -0.65rem;
		left: 0.4rem;
		padding: 0 0.3rem;
		background: var(--ground);
		color: var(--cyan);
		font: 600 var(--type-caption-1) / 1.2 var(--body);
	}
	.ticks {
		position: relative;
		height: 1.25rem;
		color: var(--quiet);
		font: var(--type-caption-1) / 1.2 var(--numbers);
	}
	.ticks span {
		position: absolute;
		translate: -50% 0;
		white-space: nowrap;
	}
	.ticks .start {
		translate: 0 0;
	}
	.ticks .end {
		translate: -100% 0;
	}
	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem 1rem;
		margin-top: var(--space-3);
		color: var(--quiet);
		font-size: var(--type-caption-1);
	}
	.key span {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}
	.key i {
		display: inline-block;
		width: 0.9rem;
		height: 0.6rem;
		border-radius: 2px;
	}
	/* The bars are drawn on a strip of night in either look, and so are their keys. */
	.key .stays-dark {
		display: inline-grid;
		padding: 2px;
		width: auto;
		height: auto;
		border-radius: 3px;
		background: var(--raised);
	}
	.steps {
		margin-top: var(--space-4);
	}
	.moments {
		display: grid;
		gap: 0;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.moments li {
		display: grid;
		grid-template-columns: 4.75rem 1fr;
		gap: var(--space-3);
		padding: var(--space-3) 0;
		border-top: 1px solid var(--line-soft);
	}
	.moments time {
		color: var(--quiet);
		font: var(--type-subhead) / 1.35 var(--numbers);
		white-space: nowrap;
	}
	.moments strong {
		font-weight: 600;
	}
	.moments p {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.moments .best-from strong,
	.moments .best-until strong,
	.moments .best-from time,
	.moments .best-until time {
		color: var(--cyan);
	}
	.moments .core-rise strong,
	.moments .event strong {
		color: var(--highlight);
	}
	@media (max-width: 26rem) {
		.timeline {
			--gutter: 4.5rem;
		}
	}
</style>
