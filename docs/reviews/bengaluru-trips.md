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
| 1 | Vijaya Nagar | Bheemeshwari Adventure and Nature Camp | 90 | 98.4 | 106 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.96641,77.53538&destination=12.31259,77.27691&travelmode=driving) |
| 2 | Channaveeraiahna Palya | Devarayanadurga | 59 | 76.6 | 69 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.8743,77.48672&destination=13.37405,77.21434&travelmode=driving) |
| 3 | Gottigere | Galibore Nature Camp | 294 | 88.2 | 176 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.85665,77.58775&destination=12.28206,77.37493&travelmode=driving) |
| 4 | Electronics City Phase 1 | K Gudi Wilderness Camp | 149 | 196.0 | 176 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.84975,77.66517&destination=11.90405,77.12213&travelmode=driving) |
| 5 | Chikkanayakanahalli | Hotel Mayura Biligiri, BR Hills | 146 | 189.5 | 172 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.8922,77.69423&destination=11.99614,77.14039&travelmode=driving) |
| 6 | Panathur | Hotel Mayura Nisarga, Pearl Valley | 36 | 37.0 | 40 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.93515,77.70472&destination=12.68602,77.66503&travelmode=driving) |
| 7 | Brookefield | Mayura Pavithra, Yediyur | 92 | 108.1 | 103 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.96554,77.71799&destination=12.98047,76.85644&travelmode=driving) |
| 8 | Garudacharpalya | Hotel Mayura Pine Top, Nandi Hills | 67 | 69.8 | 72 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.99332,77.70047&destination=13.36878,77.68485&travelmode=driving) |
| 9 | Banaswadi | Hotel Mayura Sangama, Mekedatu | 92 | 106.5 | 99 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.01422,77.65186&destination=12.28913,77.43176&travelmode=driving) |
| 10 | Manchappanahalli | Vainu Bappu Observatory, Kavalur | 132 | 183.8 | 152 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.14139,77.72622&destination=12.57661,78.82218&travelmode=driving) |
| 11 | Huvinayakanahalli | Bheemeshwari Adventure and Nature Camp | 123 | 133.9 | 135 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.14791,77.68968&destination=12.31259,77.27691&travelmode=driving) |
| 12 | Kannamangala | Devarayanadurga | 64 | 85.3 | 78 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.21521,77.66685&destination=13.37405,77.21434&travelmode=driving) |
| 13 | Dodda Cheemanahalli | Galibore Nature Camp | 341 | 140.4 | 220 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.24617,77.62124&destination=12.28206,77.37493&travelmode=driving) |
| 14 | Judicial Layout | K Gudi Wilderness Camp | 170 | 205.3 | 194 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.08378,77.58605&destination=11.90405,77.12213&travelmode=driving) |
| 15 | Vidyaranyapura | Hotel Mayura Biligiri, BR Hills | 160 | 190.4 | 173 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.07667,77.55764&destination=11.99614,77.14039&travelmode=driving) |
| 16 | Peenya | Hotel Mayura Nisarga, Pearl Valley | 54 | 60.4 | 57 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.03294,77.52732&destination=12.68602,77.66503&travelmode=driving) |
