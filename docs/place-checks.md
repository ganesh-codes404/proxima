# Checking a place

Someone may drive to a place at night because Cosmos suggested it. If there is any doubt, do not publish.

## What counts as proof

Only three things confirm a fact: a visit, a phone call, or an official source with a link. Maps, blogs, reviews and magazine lists help find places but prove nothing.

## Steps

1. **Find.** Start with state-run stays, forest and tourism departments, and astronomy clubs.
2. **Reject early** if the place closes before dark, is in restricted forest, is private without public booking, or takes more than about 3 hours to reach.
3. **Desk check.** Note what the official source says, with a link and date. Leave everything else as not confirmed.
4. **Call,** using the questions below. Record the date and the person's role. Never record their name or number.
5. **Visit** if possible, in daylight first.
6. **Second review.** Someone else reads the evidence, using the sheet in [reviews/](reviews/). For Bengaluru the pipeline writes that sheet, [reviews/bengaluru.md](reviews/bengaluru.md), with these questions for every lead. The app will not show a place without the date of this review.
7. **Publish** only if guests may watch the sky from an open area late at night. A room for the night does not prove that. Publish in `src/content/destinations/`, in the region's own file, keeping the lead's id, with a re-check date no more than six months after the check. Then:
   1. `npm run weather-points`, so the weather service knows the place's 10 km square;
   2. `npm run published-places`, so the pipeline knows where it is;
   3. in a region with starting neighbourhoods, `colima start`, then `cd pipeline && uv run python -m cosmos_pipeline <region> destinations`, for its darkness, horizon and a trip from every starting neighbourhood. Then `colima stop`;
   4. `npm run place-status`, which lists anything still missing, then `npm test`. The tests fail until every step is done.

`npm run place-status` also shows, for each draft, what is left before it may be published.

Hide a place as soon as a problem is reported, then investigate. Add the report to its `reports` with `status: 'open'`: the app hides the place until the report is marked resolved. Never record who reported it.

## Questions to ask

- Can visitors be here after 9 pm? Must they stay overnight or book?
- Is there an open area for looking at the sky? May guests use it late at night?
- Can nearby lights be turned off?
- Is someone on site all night?
- What is the road like for a small car after dark?
- Are there toilets, food and phone signal?
- Are there wildlife, water or security concerns?
- Are there months when you close?
- What hours may visitors be there? Is there parking, and drinking water?

## On a visit, also note

- Lights and glow on the horizon, and in which direction
- Trees or hills that block the sky
- Whether the Milky Way is visible on a clear, moonless night. This is the only fact a visit alone can confirm, recorded as `skySeen`. `npm run darkness-check` then sets it against the darkness model: see [reports/darkness-comparison.md](reports/darkness-comparison.md)
- Anything that would make you uneasy bringing your own family
