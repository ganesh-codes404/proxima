<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { fit } from './fit.ts';
	import { screens } from './screens.ts';

	// Shown once, on a person's first visit: what Cosmos is for, in two questions, and what stays on their phone.
	// Remembered on this device only. Development pages never show it.

	const SEEN = 'cosmos:welcomed';
	let dialog: HTMLDialogElement;
	let inner: HTMLDivElement;
	const screenAt = (path: string) => screens.find((screen) => screen.path === path)!;
	const [tonight, whereTo] = [screenAt('/'), screenAt('/discover')];

	onMount(() => {
		if (page.url.pathname.startsWith('/dev')) return;
		try {
			if (localStorage.getItem(SEEN)) return;
		} catch {
			return; // storage is blocked, so it could never be dismissed for good
		}
		dialog.showModal();
		// Start at the top of what it says, not on its button: a screen reader reads it from the start, and iPhone does
		// not draw a keyboard focus ring around a button nobody has reached by keyboard.
		inner.focus({ preventScroll: true });
	});
	function close() {
		try {
			localStorage.setItem(SEEN, '1');
		} catch {}
		dialog.close();
	}
</script>

<dialog bind:this={dialog} aria-labelledby="welcome-title" onclose={close}>
	<div class="inner" tabindex="-1" bind:this={inner}>
		<p class="ask">New to stargazing?</p>
		<h2 id="welcome-title" class="big yes" {@attach fit(190)}><span>Look up.</span></h2>
		<p class="lead">Cosmos answers two questions for your city, worked out for tonight's real sky.</p>
		<ul>
			{#each [tonight, whereTo] as screen (screen.path)}
				<li>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d={screen.icon} /></svg>
					<div>
						<h3>{screen.question}</h3>
						<p>
							{screen === tonight
								? 'Whether the sky will be clear enough to step outside, and what you will see.'
								: 'The darkest sky you can reach from your neighbourhood, the best night, and when to leave.'}
						</p>
					</div>
				</li>
			{/each}
		</ul>
		<p class="note">Your exact location never leaves your phone. Weather is asked for by a rounded square about 10 km wide.</p>
		<button type="button" class="btn" onclick={close}>Start with tonight</button>
	</div>
</dialog>

<style>
	dialog {
		width: 100%;
		max-width: 100%;
		height: 100%;
		max-height: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		background:
			radial-gradient(110% 55% at 50% 112%, rgb(139 157 255 / 0.2), transparent 62%),
			radial-gradient(60% 30% at 85% 100%, rgb(85 214 210 / 0.07), transparent 70%),
			var(--ground);
		color: var(--text);
	}
	dialog::backdrop {
		background: var(--ground);
	}
	.inner:focus {
		outline: none;
	}
	.inner {
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		min-height: 100%;
		max-width: 34rem;
		margin: 0 auto;
		padding: calc(2rem + env(safe-area-inset-top)) 1.25rem calc(2rem + env(safe-area-inset-bottom));
	}
	h2.big {
		margin: 0.3rem 0 1.25rem;
	}
	.lead {
		font-size: var(--type-title-3);
	}
	ul {
		margin: 1.5rem 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: 2rem 1fr;
		gap: 0.9rem;
		padding: 0.9rem 0;
		border-top: 1px solid var(--line);
	}
	svg {
		width: 2rem;
		height: 2rem;
		fill: none;
		stroke: var(--accent-ink);
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	li p {
		margin-top: 0.2rem;
		color: var(--quiet);
	}
	.note {
		margin-bottom: 1.5rem;
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.btn {
		align-self: flex-start;
		min-height: 3.25rem;
		padding-inline: 1.5rem 2rem;
		font-size: var(--type-body);
	}
</style>
