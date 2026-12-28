# Travel times for Hyderabad: check by hand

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
| 1 | Langar Hauz | Domalapenta rooms, Amrabad | 137 | 200.3 | 149 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.37742,78.42166&destination=16.1051,78.8969&travelmode=driving) |
| 2 | Mir Mahmood Colony | Forest Trek Park, Manchirevula | 17 | 15.8 | 18 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.34922,78.42765&destination=17.37697,78.35379&travelmode=driving) |
| 3 | Jahanuma | Haritha Valley View Resort, Ananthagiri Hills | 65 | 77.8 | 71 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.34371,78.4617&destination=17.31201,77.87549&travelmode=driving) |
| 4 | Gurramguda | Haritha Hotel, Edupayala | 91 | 140.6 | 99 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.29419,78.56756&destination=18.0144,78.1631&travelmode=driving) |
| 5 | Bairamalguda | Haritha Hotel, Ranganayak Sagar | 102 | 134.1 | 119 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.34221,78.54584&destination=18.1529,78.8805&travelmode=driving) |
| 6 | Peerzadiguda | Munnanur Jungle Resort, Amrabad | 113 | 152.1 | 124 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.3944,78.59222&destination=16.3755,78.7571&travelmode=driving) |
| 7 | Bhavani Nagar | Singoor state hotel | 87 | 117.9 | 100 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.44547,78.56524&destination=17.75607,77.94068&travelmode=driving) |
| 8 | Chilkalguda | The Breeze, Ananthagiri Hills | 69 | 83.0 | 76 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.43142,78.50736&destination=17.32283,77.86186&travelmode=driving) |
| 9 | Tirumalagiri | Vijay Vihar, Nagarjuna Sagar | 132 | 158.1 | 142 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.47428,78.50737&destination=16.61097,79.29645&travelmode=driving) |
| 10 | Rasoolpura | Domalapenta rooms, Amrabad | 151 | 213.9 | 162 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.44699,78.47861&destination=16.1051,78.8969&travelmode=driving) |
| 11 | HAL Township | Forest Trek Park, Manchirevula | 32 | 28.0 | 32 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.47081,78.45492&destination=17.37697,78.35379&travelmode=driving) |
| 12 | Roadamestry Nagar | Haritha Valley View Resort, Ananthagiri Hills | 87 | 93.0 | 82 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.51241,78.43055&destination=17.31201,77.87549&travelmode=driving) |
| 13 | Kukatpally | Haritha Hotel, Edupayala | 62 | 81.1 | 64 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.49294,78.40537&destination=18.0144,78.1631&travelmode=driving) |
| 14 | Ameenpur | Haritha Hotel, Ranganayak Sagar | 96 | 122.7 | 108 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.52383,78.32416&destination=18.1529,78.8805&travelmode=driving) |
| 15 | Asian Colony | Munnanur Jungle Resort, Amrabad | 118 | 177.7 | 127 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.51648,78.29527&destination=16.3755,78.7571&travelmode=driving) |
| 16 | Prashant Hills | Singoor state hotel | 62 | 79.3 | 69 |  |  | [Directions](https://www.google.com/maps/dir/?api=1&origin=17.41998,78.38362&destination=17.75607,77.94068&travelmode=driving) |
