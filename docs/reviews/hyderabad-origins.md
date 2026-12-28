# Starting neighbourhoods for Hyderabad: review

Made by the pipeline (`pipeline/`, step `origins`) from OpenStreetMap data and the Global Human Settlement Layer. **Not yet reviewed.**

## How they were chosen

1. **The city:** the urban centre that holds the city's point, in the European Commission's Global Human Settlement Layer for 2020 (GHS-SMOD R2023A, CC BY 4.0). An urban centre is 1 km cells with at least 1,500 people per km², in a cluster of at least 50,000 people, with gaps filled. Cells that are at least half built-up can be added. This is the definition the UN Statistical Commission endorsed in 2020. It covers 870 km².
2. **Candidates:** every named place inside it tagged suburb, quarter, neighbourhood, village, hamlet: 1562. Villages and hamlets count because the city has grown around them. Left out: 61 with no name and 1818 outside the urban centre, within 60 km of the city's point.
3. **Moved to a road:** each candidate was moved to the nearest road a car can use. 0 had no road nearby and were dropped.
4. **Spaced out:** places with a Wikidata or Wikipedia link first, as a sign that people know the name, then in the order suburb, quarter, neighbourhood, village, hamlet, nearer the centre first. Each was kept only if at least 3 km from every one kept before it.

**Result:** 62 starting neighbourhoods in 16 squares of 10 km.

- Of the urban centre, 76% lies within 2 km of a starting point, and none of it is more than 4.7 km from one.

The map file [hyderabad-origins.geojson](hyderabad-origins.geojson) shows the urban centre and every starting point. GitHub and [geojson.io](https://geojson.io) can display it.

## What to check

- Is each name one people in the city would recognise?
- Is any well-known part of the city missing, or is any point in the wrong place?
- Was a point moved onto an unsuitable road? The "Moved" column says how far.
- Names marked in the last column share a name with another point, or may not say where they are on their own.

Record the outcome here, with the date and your name, then run the pipeline again if anything changes.

## The list

| Name | Tagged as | Map record | Position, on the road | Square | Moved | Look closely |
| --- | --- | --- | --- | --- | --- | --- |
| Afzalgunj | suburb, well known | [node/2948168552](https://www.openstreetmap.org/node/2948168552) | 17.37350, 78.47632 | n0e0 | 2 m |  |
| Almasguda | suburb, well known | [node/2949103095](https://www.openstreetmap.org/node/2949103095) | 17.30833, 78.53307 | s1e1 | 2 m |  |
| Alwal | suburb, well known | [node/2923174834](https://www.openstreetmap.org/node/2923174834) | 17.50225, 78.50877 | n1e1 | 10 m |  |
| Ameenpur | suburb, well known | [node/5605051509](https://www.openstreetmap.org/node/5605051509) | 17.52383, 78.32416 | n2w1 | 4 m |  |
| Asian Colony | neighbourhood | [node/5605051923](https://www.openstreetmap.org/node/5605051923) | 17.51648, 78.29527 | n1w2 | 8 m |  |
| Aziz Bagh | neighbourhood | [node/2935013541](https://www.openstreetmap.org/node/2935013541) | 17.40348, 78.40687 | n0w1 | 10 m |  |
| Bachupally | suburb, well known | [node/2002214372](https://www.openstreetmap.org/node/2002214372) | 17.54098, 78.36356 | n2w1 | 8 m |  |
| Bairamalguda | suburb, well known | [node/2948307775](https://www.openstreetmap.org/node/2948307775) | 17.34221, 78.54584 | n0e1 | 10 m |  |
| Balaji Nagar | suburb | [node/2923186591](https://www.openstreetmap.org/node/2923186591) | 17.51490, 78.55715 | n1e1 | 1 m |  |
| Banjara Hills | suburb, well known | [node/1986351715](https://www.openstreetmap.org/node/1986351715) | 17.41784, 78.43948 | n0e0 | 46 m |  |
| Barkas | suburb, well known | [node/2949099734](https://www.openstreetmap.org/node/2949099734) | 17.31172, 78.48382 | s1e0 | 3 m |  |
| Bhavani Nagar | neighbourhood | [node/2929579778](https://www.openstreetmap.org/node/2929579778) | 17.44547, 78.56524 | n1e1 | 10 m |  |
| BHEL MIG Phase 2, Vidyut Nagar | neighbourhood | [node/4125322701](https://www.openstreetmap.org/node/4125322701) | 17.47756, 78.28669 | n1w2 | 18 m |  |
| Boduppal | suburb, well known | [node/2935016447](https://www.openstreetmap.org/node/2935016447) | 17.42012, 78.58265 | n0e1 | 15 m |  |
| Bolarum | suburb, well known | [node/2921494803](https://www.openstreetmap.org/node/2921494803) | 17.52974, 78.51563 | n2e1 | 16 m |  |
| Champapet | suburb, well known | [node/2948309775](https://www.openstreetmap.org/node/2948309775) | 17.34457, 78.51676 | n0e1 | 22 m |  |
| Chanda Nagar | suburb, well known | [node/2923222381](https://www.openstreetmap.org/node/2923222381) | 17.49379, 78.32468 | n1w1 | 20 m |  |
| Cherlapally | suburb, well known | [node/2926905064](https://www.openstreetmap.org/node/2926905064) | 17.46873, 78.60300 | n1e2 | 55 m |  |
| Chilkalguda | suburb, well known | [node/2930536677](https://www.openstreetmap.org/node/2930536677) | 17.43142, 78.50736 | n1e1 | 24 m |  |
| Dammaiguda | village, well known | [node/5390598298](https://www.openstreetmap.org/node/5390598298) | 17.50379, 78.59130 | n1e1 | 8 m |  |
| DD Colony | neighbourhood | [node/3415837314](https://www.openstreetmap.org/node/3415837314) | 17.40425, 78.51560 | n0e1 | 8 m |  |
| Doolapally | suburb | [node/3858661566](https://www.openstreetmap.org/node/3858661566) | 17.54642, 78.46782 | n2e0 | 5 m |  |
| Financial District | suburb, well known | [node/10724816503](https://www.openstreetmap.org/node/10724816503) | 17.41304, 78.33829 | n0w1 | 37 m |  |
| Gachibowli | suburb, well known | [node/701232038](https://www.openstreetmap.org/node/701232038) | 17.44387, 78.35214 | n1w1 | 33 m |  |
| Gagan Pahad | suburb | [node/2949089152](https://www.openstreetmap.org/node/2949089152) | 17.29882, 78.41752 | s1e0 | 1 m |  |
| Gandimaisamma | suburb | [node/571350232](https://www.openstreetmap.org/node/571350232) | 17.57499, 78.42334 | n2e0 | 27 m |  |
| Gurramguda | suburb | [node/2949112469](https://www.openstreetmap.org/node/2949112469) | 17.29419, 78.56756 | s1e1 | 4 m |  |
| Habsiguda | suburb, well known | [node/1361329778](https://www.openstreetmap.org/node/1361329778) | 17.41551, 78.54265 | n0e1 | 6 m |  |
| HAL Township | neighbourhood | [node/2926310706](https://www.openstreetmap.org/node/2926310706) | 17.47081, 78.45492 | n1e0 | 21 m |  |
| Hayathnagar | suburb, well known | [node/1323176693](https://www.openstreetmap.org/node/1323176693) | 17.32812, 78.60449 | s1e2 | 5 m |  |
| Himayat Nagar | suburb, well known | [node/2935028749](https://www.openstreetmap.org/node/2935028749) | 17.40395, 78.48351 | n0e0 | 6 m |  |
| HITEC City | suburb, well known | [node/2926946739](https://www.openstreetmap.org/node/2926946739) | 17.45084, 78.38335 | n1w1 | 12 m |  |
| Jahanuma | suburb, well known | [node/2948276335](https://www.openstreetmap.org/node/2948276335) | 17.34371, 78.46170 | n0e0 | 47 m |  |
| Jalapally | suburb | [node/2949115612](https://www.openstreetmap.org/node/2949115612) | 17.28370, 78.45061 | s1e0 | 21 m |  |
| Jubilee Hills | suburb, well known | [node/2926946740](https://www.openstreetmap.org/node/2926946740) | 17.43064, 78.41036 | n1e0 | 23 m |  |
| Kapra | suburb, well known | [node/2924400677](https://www.openstreetmap.org/node/2924400677) | 17.48463, 78.56104 | n1e1 | 3 m |  |
| Kismatpur | village, well known | [node/2949041980](https://www.openstreetmap.org/node/2949041980) | 17.33487, 78.39267 | s1w1 | 28 m |  |
| Kukatpally | suburb, well known | [node/1184187429](https://www.openstreetmap.org/node/1184187429) | 17.49294, 78.40537 | n1w1 | 18 m |  |
| Langar Hauz | suburb, well known | [node/2461496898](https://www.openstreetmap.org/node/2461496898) | 17.37742, 78.42166 | n0e0 | 23 m |  |
| Mailardevpally | suburb | [node/2949063984](https://www.openstreetmap.org/node/2949063984) | 17.32003, 78.44601 | s1e0 | 5 m |  |
| Mallepally | suburb, well known | [node/2935023027](https://www.openstreetmap.org/node/2935023027) | 17.39206, 78.45465 | n0e0 | 4 m |  |
| Mir Mahmood Colony | neighbourhood | [node/2948244228](https://www.openstreetmap.org/node/2948244228) | 17.34922, 78.42765 | n0e0 | 11 m |  |
| Miyapur | suburb, well known | [node/4711167390](https://www.openstreetmap.org/node/4711167390) | 17.49819, 78.35686 | n1w1 | 11 m |  |
| Moosapet | suburb, well known | [node/2926310708](https://www.openstreetmap.org/node/2926310708) | 17.46881, 78.42069 | n1e0 | 31 m |  |
| Moosarambagh | suburb, well known | [node/2948197404](https://www.openstreetmap.org/node/2948197404) | 17.37414, 78.51583 | n0e1 | 36 m |  |
| Nagole | suburb, well known | [node/1595461956](https://www.openstreetmap.org/node/1595461956) | 17.37755, 78.56012 | n0e1 | 2 m |  |
| Narsingi | suburb, well known | [node/2935018015](https://www.openstreetmap.org/node/2935018015) | 17.39147, 78.35988 | n0w1 | 6 m |  |
| Patancheru | suburb, well known | [node/571352294](https://www.openstreetmap.org/node/571352294) | 17.52855, 78.26737 | n2w2 | 9 m |  |
| Peerzadiguda | suburb | [node/2942962635](https://www.openstreetmap.org/node/2942962635) | 17.39440, 78.59222 | n0e1 | 34 m |  |
| Pragathi Nagar | suburb, well known | [node/1906537006](https://www.openstreetmap.org/node/1906537006) | 17.52002, 78.39677 | n2w1 | 12 m |  |
| Prashant Hills | neighbourhood | [node/4462885274](https://www.openstreetmap.org/node/4462885274) | 17.41998, 78.38362 | n0w1 | 42 m |  |
| Pride Hills | neighbourhood | [node/6273479418](https://www.openstreetmap.org/node/6273479418) | 17.29209, 78.50901 | s1e1 | 16 m |  |
| Qutubullapur | suburb, well known | [node/2923086477](https://www.openstreetmap.org/node/2923086477) | 17.50472, 78.45892 | n1e0 | 1 m |  |
| Rasoolpura | suburb | [node/2929460758](https://www.openstreetmap.org/node/2929460758) | 17.44699, 78.47861 | n1e0 | 19 m |  |
| Roadamestry Nagar | neighbourhood | [node/9923737271](https://www.openstreetmap.org/node/9923737271) | 17.51241, 78.43055 | n1e0 | 8 m |  |
| Safilguda | suburb, well known | [node/2926905028](https://www.openstreetmap.org/node/2926905028) | 17.46654, 78.53979 | n1e1 | 9 m |  |
| Self Finance Colony | neighbourhood | [node/4496383379](https://www.openstreetmap.org/node/4496383379) | 17.32271, 78.56599 | s1e1 | 11 m |  |
| SR Nagar | suburb, well known | [node/2926974781](https://www.openstreetmap.org/node/2926974781) | 17.44510, 78.44488 | n1e0 | 15 m |  |
| Sun City | neighbourhood | [node/7392806368](https://www.openstreetmap.org/node/7392806368) | 17.36206, 78.39732 | n0w1 | 8 m |  |
| Swarnadhama Nagar | neighbourhood | [node/2924219013](https://www.openstreetmap.org/node/2924219013) | 17.48695, 78.48131 | n1e0 | 15 m |  |
| Tirumalagiri | suburb, well known | [node/2926901348](https://www.openstreetmap.org/node/2926901348) | 17.47428, 78.50737 | n1e1 | 62 m |  |
| Venkatarama Colony | neighbourhood | [node/2921475374](https://www.openstreetmap.org/node/2921475374) | 17.54108, 78.43205 | n2e0 | 18 m |  |
