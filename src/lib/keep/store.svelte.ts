// What a person keeps: saved places and events, plans for a night out, and the places they looked at lately. All
// of it stays on this device, in the browser's own storage. There are no accounts, and nothing here is sent anywhere.

export type Kept = {
	kind: 'place' | 'event';
	id: string;
	name: string;
	/** Where it opens. */
	href: string;
	/** A line under the name: "Peak, Chikkamagaluru" or "Night of 3 January". */
	line: string;
	/** A photo's address, when there is one. */
	photo: string | null;
	keptAt: string;
};

export type PlanStep = { time: string | null; title: string; text: string };
export type Plan = {
	id: string;
	madeAt: string;
	/** The night, as the date it starts. */
	date: string;
	place: { id: string | null; name: string; line: string; href: string; photo: string | null; at: { lat: number; lon: number } };
	/** What it is for, when it was planned for an event. */
	event: { id: string; name: string } | null;
	verdict: { answer: string; tone: 'yes' | 'maybe' | 'no' | 'plain'; line: string };
	best: { from: string; until: string } | null;
	steps: PlanStep[];
	/** What could change the plan: always that nobody has checked the spot, and any restricted land. */
	cautions: string[];
};

const KEYS = { kept: 'cosmos:saved', plans: 'cosmos:plans', recent: 'cosmos:recent' } as const;
const RECENT_MOST = 8;

function read<T>(key: string): T[] {
	try {
		const value = JSON.parse(localStorage.getItem(key) ?? '[]');
		return Array.isArray(value) ? (value as T[]) : [];
	} catch {
		return [];
	}
}
function write(key: string, value: unknown) {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// Private browsing can refuse storage. What was kept then lasts until the page closes.
	}
}

export const keep = $state<{ kept: Kept[]; plans: Plan[]; recent: Kept[]; ready: boolean }>({ kept: [], plans: [], recent: [], ready: false });

/** Reads what this device kept. Called once, when the app opens. */
export function loadKept() {
	keep.kept = read<Kept>(KEYS.kept).filter((item) => item && typeof item.id === 'string' && typeof item.href === 'string');
	keep.plans = read<Plan>(KEYS.plans).filter((plan) => plan && typeof plan.id === 'string' && typeof plan.date === 'string');
	keep.recent = read<Kept>(KEYS.recent).filter((item) => item && typeof item.id === 'string').slice(0, RECENT_MOST);
	keep.ready = true;
	// Another tab may keep something too.
	addEventListener('storage', (event) => {
		if (event.key === KEYS.kept || event.key === KEYS.plans || event.key === KEYS.recent) loadAgain();
	});
}
function loadAgain() {
	keep.kept = read<Kept>(KEYS.kept);
	keep.plans = read<Plan>(KEYS.plans);
	keep.recent = read<Kept>(KEYS.recent);
}

export const isKept = (kind: Kept['kind'], id: string) => keep.kept.some((item) => item.kind === kind && item.id === id);

/** Saves it, or takes it out again. Returns true when it is now saved. */
export function toggleKept(item: Omit<Kept, 'keptAt'>): boolean {
	const there = isKept(item.kind, item.id);
	keep.kept = there
		? keep.kept.filter((kept) => !(kept.kind === item.kind && kept.id === item.id))
		: [{ ...item, keptAt: new Date().toISOString() }, ...keep.kept];
	write(KEYS.kept, keep.kept);
	return !there;
}

/** Remembers a place someone opened, most recent first. */
export function sawPlace(item: Omit<Kept, 'keptAt'>) {
	keep.recent = [{ ...item, keptAt: new Date().toISOString() }, ...keep.recent.filter(({ id }) => id !== item.id)].slice(0, RECENT_MOST);
	write(KEYS.recent, keep.recent);
}
export function forgetRecent() {
	keep.recent = [];
	write(KEYS.recent, []);
}

export function savePlan(plan: Omit<Plan, 'id' | 'madeAt'>): Plan {
	const made: Plan = { ...plan, id: `${plan.date}-${Math.random().toString(36).slice(2, 8)}`, madeAt: new Date().toISOString() };
	keep.plans = [...keep.plans, made].toSorted((a, b) => a.date.localeCompare(b.date));
	write(KEYS.plans, keep.plans);
	return made;
}
export function deletePlan(id: string) {
	keep.plans = keep.plans.filter((plan) => plan.id !== id);
	write(KEYS.plans, keep.plans);
}

/** Plans for tonight or later, soonest first, and plans for nights already past, latest first. */
export function plansBy(today: string) {
	return {
		coming: keep.plans.filter(({ date }) => date >= today),
		past: keep.plans.filter(({ date }) => date < today).toReversed()
	};
}
