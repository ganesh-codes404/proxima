# Bengaluru leads: Phase 5 report

28 December 2026. Every number below comes from files the pipeline wrote, listed in [provenance.json](../../src/content/regions/bengaluru/provenance.json). The sheet for calls is [reviews/bengaluru.md](../reviews/bengaluru.md).

## In short

- **12 leads**, each with an official page read on 28 December 2026 and a short note of what it says. Four are new: Hotel Mayura Biligiri and K Gudi Wilderness Camp, both at BR Hills, Hotel Mayura Nisarga at Pearl Valley, and Bannerghatta Nature Camp.
- **A protected-area screen** built from OpenStreetMap alone, with no WDPA (decision D9). Five leads are inside a sanctuary or reserved forest on the map. Three more are within 1 km of an edge.
- **203 map candidates**: places the map tags as somewhere to stay, a viewpoint or a peak, at atlas level 2 or darker and within 3 hours by car. They are for a desk check before anyone calls.
- **The review sheet** gives each lead its source, travel times, darkness, horizon, the map screen and the questions from [place-checks.md](../place-checks.md). Answers written in it survive every run.
- **Leads never reach the app.** Tests check the app's data, its source and the finished site for every lead's id and name.
- **A second run writes the same bytes.**

## The leads

Leads are not destinations: nothing about them is confirmed.

| Lead | Kind | Car from the city's point | Town light, 2015, compared with a natural sky | Satellite light, 2025 against 2014 | Map screen |
| --- | --- | --- | --- | --- | --- |
| Hotel Mayura Sangama, Mekedatu | state-run stay | 84 min | 0.178 (level 2) | ×2.64 | 0.02 km from Chilandi State Forest; 0.1 km from Cauvery WLS |
| Hotel Mayura Pine Top, Nandi Hills | state-run stay | 63 min | 1.31 (level 3) | ×3.3 | nothing found |
| Galibore Nature Camp | camp | 310 min | 0.176 (level 2) | ×2.21 | inside Chilandi State Forest; inside Cauvery WLS |
| Bheemeshwari Adventure and Nature Camp | camp | 97 min | 0.218 (level 2) | ×2.27 | inside Cauvery WLS; inside Chilandi State Forest |
| Vainu Bappu Observatory, Kavalur | observatory | 144 min | 0.188 (level 2) | ×2.4 | inside Puttūr Reserved Forest |
| Hotel Mayura Bharachukki, Shivanasamudra | state-run stay | no map record | | | |
| Mayura Pavithra, Yediyur | state-run stay | 75 min | 0.884 (level 3) | ×1.66 | nothing found |
| Devarayanadurga | public open space | 64 min | 0.842 (level 3) | ×2.46 | 0.16 km from Thimlapura WLS |
| Hotel Mayura Biligiri, BR Hills | state-run stay | 141 min | 0.221 (level 2) | ×1.04 | inside BRT Wildlife Sanctuary |
| K Gudi Wilderness Camp | camp | 152 min | 0.16 (level 2) | ×1.63 | inside BRT Wildlife Sanctuary |
| Hotel Mayura Nisarga, Pearl Valley | state-run stay | 43 min | 2.28 (level 3) | ×2.21 | 0.75 km from Mahadeeshwara State Forest |
| Bannerghatta Nature Camp | camp | no map record | | | |

Galibore's 310 minutes come from 7.5 km of track, which the router drives at a crawl. Its section in the sheet says so.

What the official pages add, for whoever calls:

- **Galibore** is the only page that mentions the sky. Guests may "converse with the stars, reclined on a lawn chair or stretched out on a hammock", and dinner runs until 10 pm.
- **K Gudi, Galibore, Bheemeshwari and Bannerghatta** run guided night trails "within our campus". That suggests guests stay inside the camp after dark. Ask.
- **K Gudi** says there is no campfire in summer or the rains.
- **Vainu Bappu Observatory**'s page, updated 6 February 2026, says visits to the large telescope are suspended for maintenance. Saturday sky viewing through a 15 cm telescope, 7 to 10 pm, goes on with no booking.
- **Nandi Hills**: guests must check in before 6 pm.

### Why these four were added

They are the official stays on the [KSTDC](https://kstdc.co/mayura-hotels/) and [Jungle Lodges](https://www.junglelodges.com/) lists that lie within about 3 hours and were not already leads or rejected. Left out, in or beside a town: Mayura Hoysala in Mysuru, Riverview in Srirangapatna and Kauvery at the lit Brindavan Gardens. Left out as more than 3 hours away: Belur, Halebeedu, Kabini and Bandipur.

The state tourism sites of Andhra Pradesh and Tamil Nadu draw their pages with scripts, so they could not be read. Their stays at Horsley Hills and Yelagiri are not leads until someone reads the official pages in a browser. On the map, a guest house tagged "APTDC" appears among the candidates.

Bannerghatta Nature Camp has no map record. Like Bharachukki, it has no travel times, darkness, horizon or screen until someone finds it on OpenStreetMap.

## The protected-area screen

[screen.py](../../pipeline/cosmos_pipeline/screen.py) reads every OpenStreetMap area tagged as protected, a nature reserve, military land, or a forest named as a reserved or state forest: 582 areas in the extract. Each is judged by its own tags. A sanctuary relation's member ways come out with their own tags, such as islets and bare rock, and are dropped.

| What the map says | Areas | A place inside is |
| --- | --- | --- |
| Wildlife sanctuary, bird sanctuary, national park, tiger reserve, conservation or community reserve | 112 | Flagged **restricted unless an official stay** |
| Reserved or state forest | 193 | Flagged the same |
| Protected, kind not given | 54 | Flagged the same, to be safe |
| Military land | 204 | Flagged. Map candidates on it are left out |
| Eco-sensitive zone, biodiversity heritage site, wildlife corridor, sacred or water-protection land | 19 | Noted: ask about rules. Never called restricted |

A place within 1 km of the edge of a restricting area is flagged too, with the distance. Map boundaries are drawn by hand, and Mekedatu is only 20 m from one. **No flag never means a place is outside every protected area:** the map is incomplete, so the sheet asks anyway.

The five leads inside are official stays or an official observatory. The flag tells the caller what to ask, not that the place is wrong.

## Map candidates

[candidates.py](../../pipeline/cosmos_pipeline/candidates.py) takes every feature tagged as in [CITY_INTELLIGENCE.md](../CITY_INTELLIGENCE.md) section 7: camp sites, guest houses, chalets, huts, viewpoints, peaks and observatories. It keeps a feature if:

1. a car reaches it within 3 hours from at least one starting point, read from the travel step's reachable areas;
2. it is at atlas level 2 or darker, so artificial light is at most half a natural sky's;
3. it is not on military land;
4. it has a name;
5. it is more than 500 m from every lead. The places within 500 m are listed in that lead's section instead: a Forest Department Guesthouse sits 276 m from Bheemeshwari camp.

Places to stay within 500 m of one another count as one: one resort near Coorg maps each of its 59 cottages separately.

| | Places to stay | Viewpoints | Peaks |
| --- | --- | --- | --- |
| Kept | 45 | 20 | 138 |
| Inside a restricting area | 6 | 3 | 76 |

Most are 150 minutes away or more, in Coorg, Wayanad, around Bandipur, Nagarahole and Mudumalai, and towards Chikkamagaluru. The nearest dark place to stay is the TVC Campground, 60 to 75 minutes away, which the map draws inside a protected area of unknown kind. Peaks are listed only in [leads.json](../../research/generated/bengaluru/leads.json): a peak has nobody to call and usually no road.

## The review sheet

[review.py](../../pipeline/cosmos_pipeline/review.py) writes [reviews/bengaluru.md](../reviews/bengaluru.md). It never records names or numbers. The caller opens each lead's official page for the number.

- **Questions come from place-checks.md** at every run, so the sheet asks exactly what the guide asks.
- **Answers are kept.** Rows are matched by lead and question, and candidate decisions by their map record. Tables are read only from their header row to their last row: the first version read a travel table as answers, and the run refused to write.
- **Nothing written is lost without a person deciding.** An answer for a lead that has gone, or to a question no longer asked, stops the run with a message. A decision for a candidate that has left the list moves to a table of its own.
- **Tests check what people write:** no phone numbers; each answer says how it is known (`phoned`, `visited` or an official link), with a date, and with the person's role when phoned.

## Checks

- **Made-up areas:** 24 kinds of tags give the right kind. A place inside, near an edge, beyond the near distance, in a hole, and on military land each gives the right flag and distance, to within 20 m.
- **The real screen:** Galibore and Bheemeshwari are flagged inside Cauvery WLS with the exact words.
- **The sheet:** answers and decisions survive a rerun. Answers for a lead that has gone stop the run and leave the file as it was. The real sheet is exactly what the pipeline writes from its inputs.
- **Leads never reach the app:**
  - the pipeline test reads every JSON file in `src/content/regions/bengaluru` for lead ids, names and candidate records;
  - a Vitest test reads every source file under `src/`;
  - the build check now hides every lead's id and name as well as unpublished destinations. "Checked 91 files. No unpublished destination, and none of 12 leads, is in the finished site."
- **Reruns** of the leads step write the same bytes.

## A problem found on the way: travel times shift with the request

Adding the new leads changed 89 of the 735 car times to the leads that were there before. 21 moved by more than 5 minutes, and 8 by more than 10. Two-wheeler times moved by up to 24 minutes. The changes go both ways.

Valhalla's matrix seems to search from each starting point until it has met every target. One more target changes where those searches stop. Single routes from the same router disagree too:

- From Kadathanamale to Bheemeshwari, the matrix said 130 minutes, then 142. A single route says 119.
- From Chokkanahalli by two-wheeler, the matrix said 132 minutes, where a single route says 148.

For leads this does not matter: a caller needs only a rough drive time. It will matter in Phase 6, when destinations get times that the app shows. Options:

- route every pair one by one, about 3,200 routes;
- take the faster of the matrix and the single route;
- rely on the hand check of trips.

This is listed as an open question. The travel step itself is unchanged.

## Judgements

- Within 1 km of an edge counts as near. Atlas level 2 or darker counts as dark. Places to stay within 500 m are the same place. All three are in the region file.
- A protected area whose kind the map does not give is treated as restricting.
- Eco-sensitive zones and similar areas are noted, not flagged as restricting. The sheet says to ask about rules, and makes no claim about the law.
- Candidates with no name are left out of the sheet (128), because nobody can look them up.

## Open questions

- How should Phase 6 get drive times that do not depend on the request? See above.
- Should rural resorts, tagged `tourism=hotel` or `leisure=resort`, join the map candidates? CITY_INTELLIGENCE.md lists only rural guest houses.
- The state tourism pages of Andhra Pradesh and Tamil Nadu need reading in a browser, for Horsley Hills and Yelagiri.
- Bannerghatta Nature Camp and Bharachukki need map records.

## Sources read on 28 December 2026

- KSTDC: [Mayura hotels](https://kstdc.co/mayura-hotels/), and each hotel's own page linked from the sheet
- Jungle Lodges and Resorts: [home page and resort list](https://www.junglelodges.com/), and each camp's own page
- Indian Institute of Astrophysics: [Vainu Bappu Observatory](https://www.iiap.res.in/centers/vbo/)
- Karnataka Tourism: [Devarayanadurga](https://karnatakatourism.org/en/destinations/devarayanadurga/)
- [Bangalore Astronomical Society](https://bas.org.in/)
- OpenStreetMap, through Geofabrik's extract of 26 December 2026, ODbL 1.0
