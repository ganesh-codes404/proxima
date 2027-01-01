<script lang="ts">
	import { isApp } from '#lib/app.ts';
	import { chooseAppearance, storedAppearance, type Appearance } from '#lib/theme.ts';

	// Dark, light, or as the device is set. The choice stays on this device.
	let chosen = $state<Appearance>('device');
	const options: { value: Appearance; label: string; note: string }[] = [
		{ value: 'dark', label: 'Dark', note: 'Best outside at night' },
		{ value: 'light', label: 'Light', note: 'Easier to read by day' },
		{ value: 'device', label: isApp ? 'Same as this phone' : 'Same as this device', note: 'Changes when it does' }
	];
</script>

<button type="button" class="tool appearance" popovertarget="appearance-menu" aria-label="Appearance" onclick={() => (chosen = storedAppearance())}>
	<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.25" /><path d="M12 3.75a8.25 8.25 0 0 1 0 16.5z" /></svg>
</button>
<div id="appearance-menu" popover class="menu">
	<fieldset>
		<legend>Appearance</legend>
		{#each options as { value, label, note } (value)}
			<label>
				<input type="radio" name="appearance" {value} checked={chosen === value} onchange={() => ((chosen = value), chooseAppearance(value))} />
				<span>{label}</span>
				<small>{note}</small>
			</label>
		{/each}
	</fieldset>
	<p>Dark keeps your eyes used to the dark, so you see more stars. Pictures of the night sky stay dark either way.</p>
</div>

<style>
	.appearance {
		color: inherit;
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		margin-right: -0.6rem;
	}
	.appearance svg {
		width: 1.35rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}
	.appearance path {
		fill: currentColor;
		stroke: none;
	}
	.menu {
		inset: calc(3.4rem + env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right)) auto auto;
		width: min(19rem, calc(100vw - 2rem));
		margin: 0;
		padding: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--elevated);
		color: var(--text);
		text-shadow: none;
		box-shadow: var(--shadow-float);
	}
	fieldset {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		margin-bottom: var(--space-2);
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	label {
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: var(--space-3);
		align-items: center;
		min-height: 2.75rem;
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-s);
	}
	label:has(:checked) {
		background: var(--accent-soft);
	}
	input {
		grid-row: span 2;
		width: 1.1rem;
		height: 1.1rem;
		margin: 0;
		accent-color: var(--accent);
	}
	small {
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	p {
		margin-top: var(--space-3);
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
</style>
