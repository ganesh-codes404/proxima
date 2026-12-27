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
| 4 | Electronics City Phase 1 | Mayura Pavithra, Yediyur | 83 | 116.4 | 99 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.84975,77.66517&destination=12.98047,76.85644&travelmode=driving) |
| 5 | Chikkanayakanahalli | Hotel Mayura Pine Top, Nandi Hills | 77 | 77.8 | 86 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.8922,77.69423&destination=13.36878,77.68485&travelmode=driving) |
| 6 | Panathur | Hotel Mayura Sangama, Mekedatu | 88 | 97.2 | 99 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.93515,77.70472&destination=12.28913,77.43176&travelmode=driving) |
| 7 | Brookefield | Vainu Bappu Observatory, Kavalur | 139 | 188.4 | 154 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.96554,77.71799&destination=12.57661,78.82218&travelmode=driving) |
| 8 | Garudacharpalya | Bheemeshwari Adventure and Nature Camp | 110 | 116.7 | 121 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=12.99332,77.70047&destination=12.31259,77.27691&travelmode=driving) |
| 9 | Banaswadi | Devarayanadurga | 70 | 77.4 | 77 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.01422,77.65186&destination=13.37405,77.21434&travelmode=driving) |
| 10 | Manchappanahalli | Galibore Nature Camp | 350 | 143.8 | 214 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.14139,77.72622&destination=12.28206,77.37493&travelmode=driving) |
| 11 | Huvinayakanahalli | Mayura Pavithra, Yediyur | 96 | 117.0 | 106 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.14791,77.68968&destination=12.98047,76.85644&travelmode=driving) |
| 12 | Kannamangala | Hotel Mayura Pine Top, Nandi Hills | 37 | 32.4 | 44 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.21521,77.66685&destination=13.36878,77.68485&travelmode=driving) |
| 13 | Dodda Cheemanahalli | Hotel Mayura Sangama, Mekedatu | 115 | 132.9 | 126 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.24617,77.62124&destination=12.28913,77.43176&travelmode=driving) |
| 14 | Judicial Layout | Vainu Bappu Observatory, Kavalur | 153 | 202.7 | 170 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.08378,77.58605&destination=12.57661,78.82218&travelmode=driving) |
| 15 | Vidyaranyapura | Bheemeshwari Adventure and Nature Camp | 109 | 118.5 | 120 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.07667,77.55764&destination=12.31259,77.27691&travelmode=driving) |
| 16 | Peenya | Devarayanadurga | 52 | 61.0 | 60 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=13.03294,77.52732&destination=13.37405,77.21434&travelmode=driving) |
