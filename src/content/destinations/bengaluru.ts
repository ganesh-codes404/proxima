import type { Destination } from '#lib/core/contracts.ts';

// Bengaluru's destinations. None yet: the leads in pipeline/regions/bengaluru.toml wait for calls or visits, with
// the questions in docs/reviews/bengaluru.md. A lead becomes a draft here once someone starts checking it. Keep the
// lead's id, so the review sheet and the pipeline's data match. Rules and the steps to publish: docs/place-checks.md

export const bengaluru: Destination[] = [];
