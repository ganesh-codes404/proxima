# Travel times for Bengaluru: check by hand

The pipeline's car times are for clear roads, at Valhalla's usual speed for each kind of road, never above 120 km/h. This sheet checks them against a maps app.

## How to check

1. Open each trip's directions, by car, at a quiet hour: late evening or early on a weekend morning.
2. Write the maps app's time in minutes, and the day and time you read it, such as `27 Dec, 22:30`.
3. Run `cd pipeline && uv run pytest`. The check passes when every time read is within the allowed difference.

**Allowed difference:** 25% of the maps app's time, or 15 minutes, whichever is larger. This is a judgement, set in `pipeline/tests/test_outputs.py`, and can be changed there.

The OSRM column is a second opinion, worked out with empty roads on the FOSSGIS server. It is not a check by a person.

These trips go to leads, not destinations. Nothing about the leads is confirmed.

| Trip | From | To | Cosmos, minutes | Cosmos, km | OSRM, minutes | Maps app, minutes | Read on | Directions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 2nd Block | Bheemeshwari Adventure and Nature Camp | 89 | 97.5 | 103 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.96287,77.45987&destination=12.31259,77.27691&travelmode=driving) |
| 2 | Rajarajeshwari Nagar | Devarayanadurga | 68 | 77.3 | 72 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.9277,77.5156&destination=13.37405,77.21434&travelmode=driving) |
| 3 | JP Nagar | Galibore Nature Camp | 298 | 89.3 | 179 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.90952,77.5866&destination=12.28206,77.37493&travelmode=driving) |
| 4 | Bandenallasandra | K Gudi Wilderness Camp | 159 | 204.4 | 183 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.79369,77.65093&destination=11.90405,77.12213&travelmode=driving) |
| 5 | HSR Layout | Hotel Mayura Biligiri, BR Hills | 144 | 181.0 | 168 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.91143,77.63886&destination=11.99614,77.14039&travelmode=driving) |
| 6 | Halanayakanahalli | Hotel Mayura Nisarga, Pearl Valley | 32 | 31.0 | 34 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.90066,77.68771&destination=12.68602,77.66503&travelmode=driving) |
| 7 | Samethanahalli | Mayura Pavithra, Yediyur | 105 | 127.5 | 113 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.97932,77.79077&destination=12.98047,76.85644&travelmode=driving) |
| 8 | C V Raman Nagar | Hotel Mayura Pine Top, Nandi Hills | 66 | 68.6 | 72 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.98565,77.66489&destination=13.36878,77.68485&travelmode=driving) |
| 9 | Richards Town | Hotel Mayura Sangama, Mekedatu | 87 | 102.1 | 94 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.00449,77.61716&destination=12.28913,77.43176&travelmode=driving) |
| 10 | Arkavathy Layout | Vainu Bappu Observatory, Kavalur | 148 | 196.9 | 162 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.06775,77.6219&destination=12.57661,78.82218&travelmode=driving) |
| 11 | Yelahanka | Bheemeshwari Adventure and Nature Camp | 110 | 119.2 | 123 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.1007,77.59641&destination=12.31259,77.27691&travelmode=driving) |
| 12 | Timmasandra | Devarayanadurga | 56 | 72.2 | 67 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.1715,77.58122&destination=13.37405,77.21434&travelmode=driving) |
| 13 | Vidyaranyapura | Galibore Nature Camp | 327 | 118.5 | 192 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.07667,77.55764&destination=12.28206,77.37493&travelmode=driving) |
| 14 | Chikka Banavara | K Gudi Wilderness Camp | 164 | 205.8 | 179 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.08002,77.50177&destination=11.90405,77.12213&travelmode=driving) |
| 15 | Vajarahalli | Hotel Mayura Biligiri, BR Hills | 143 | 184.1 | 170 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.10186,77.40606&destination=11.99614,77.14039&travelmode=driving) |
| 16 | Rajajinagar | Hotel Mayura Nisarga, Pearl Valley | 46 | 45.4 | 50 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.98842,77.55489&destination=12.68602,77.66503&travelmode=driving) |
