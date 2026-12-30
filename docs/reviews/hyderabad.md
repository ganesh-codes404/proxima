# Hyderabad: places waiting for a second review

Nine places have official proof that visitors can be there overnight. None is published. The pages were read on 19 December 2026. Nobody has called or visited.

**The main gap is the same for all nine: no page says guests may stand outside and look at the sky late at night.** A room for the night does not prove that. Call before publishing.

To see them in the app, run `npm run dev` and open Places. They are marked as drafts. The finished site leaves them out.

## Call these first

They mention tents, campfires, a balcony or a rooftop, so people are more likely to be outdoors after dark.

| Place | What the official page says | Ask about |
| --- | --- | --- |
| **The Breeze, Ananthagiri Hills** | Forest corporation tents. Arrive at 3 pm, bonfire and dinner after dark, leave by 10:30 am. [Page](https://deccanwoodsandtrails.com/the-breeze-at-vikarabad/) | Open area after the bonfire, lights off, exact location |
| **Haritha Valley View Resort, Ananthagiri Hills** | State-run resort with campfires. [District page](https://vikarabad.telangana.gov.in/where-to-stay/). Bookable. [State tourism list](https://tourism.telangana.gov.in/all-hotels) | Open area, nearby lights, food |
| **Munnanur Jungle Resort, Amrabad** | 12 rooms, meals, evening bonfire. Guides are required for treks and safaris. Leopards and tigers live in the reserve. [Page](https://deccanwoodsandtrails.com/munnanur-jungle-resort-on-the-tigers-trail/) | How long guests may stay outside. It has the darkest sky of the nine |
| **Domalapenta rooms, Amrabad** | Rooms with a balcony or a rooftop above the Krishna river. [Page](https://amrabadtigerreserve.com/domalapenta-akkamaha-devi-stay-package-2/) | Rooftop at night, food, exact location, real drive time |
| **Forest Trek Park, Manchirevula** | Night camp in tents every Saturday, 4:30 pm to 9:30 am. [Page](https://deccanwoodsandtrails.com/product/nature-camp/) | Exact gate, rules after dark. Close to the city, so the Milky Way will not show |

## Weaker proof

The [state tourism list](https://tourism.telangana.gov.in/all-hotels) gives only a name, a price and a booking button for these.

| Place | Ask about |
| --- | --- |
| **Vijay Vihar, Nagarjuna Sagar** | Open area, security rules near the dam |
| **Singoor state hotel** | Open area, exact location, lake or dam rules |
| **Haritha Hotel, Edupayala** | Open area, exact location. It is by a temple with very large festival crowds around Shivaratri |
| **Haritha Hotel, Ranganayak Sagar** | Open area, exact location, lake or dam rules |

## Numbers the app calculates or looks up

| Place | Town light compared with a natural sky, 2025 sky glow (2015 atlas) | Drive on empty roads | Pin |
| --- | --- | --- | --- |
| Forest Trek Park | 36 times (12.5) | 15 km, 19 min | Village only |
| The Breeze | 1.4 (0.6) | 74 km, 66 min | Hills only |
| Haritha Ananthagiri | 1.6 (0.7) | 76 km, 69 min | The resort |
| Singoor | 1.3 (0.7) | 91 km, 82 min | Village only |
| Edupayala | 0.9 (0.8) | 88 km, 82 min | Nearby road only |
| Ranganayak Sagar | 2.0 (0.7) | 113 km, 116 min | The dam, not the hotel |
| Munnanur | 1.0 (0.3) | 137 km, 116 min | The resort |
| Vijay Vihar | 1.7 (1.3) | 161 km, 133 min | The hotel |
| Domalapenta | 1.3 (1.2) | 188 km, 152 min | Village only |

The drive times look optimistic, so the app says "at least".

## To publish one

1. Someone other than the author opens the linked pages and checks every claim.
2. Call, using the questions in [place-checks.md](../place-checks.md).
3. In `src/content/destinations/hyderabad.ts`, replace each answered `unknown` with the answer, `method: 'phoned'` and the date.
4. Correct `at` and set `pin: 'exact'` if you now know the gate.
5. Add `status: 'published'` and `secondReview` with the date.
6. Run `npm run check` and `npm test`. Both refuse an entry that breaks the rules.

If guests may not watch the sky, set `openSky` to `false` and `status` to `'rejected'`, with a `reason`.
