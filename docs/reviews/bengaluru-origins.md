# Starting neighbourhoods for Bengaluru: review

Made by the pipeline (`pipeline/`, step `origins`) from OpenStreetMap data. **Not yet reviewed.** Nothing here is shown in the app yet.

## How they were chosen

1. **Built-up area:** land OpenStreetMap marks as residential, commercial, industrial, retail, with patches less than 300 m apart joined, keeping the part that contains the city's point. It covers 799 km².
2. **Candidates:** every named place inside it tagged suburb, quarter, neighbourhood, village, hamlet: 1109. Villages and hamlets count because the city has grown around them. Left out: 88 with no name and 2779 outside the built-up area, within 60 km of the city's point.
3. **Moved to a road:** each candidate was moved to the nearest road a car can use. 0 had no road nearby and were dropped.
4. **Spaced out:** places with a Wikidata or Wikipedia link first, as a sign that people know the name, then in the order suburb, quarter, neighbourhood, village, hamlet, nearer the centre first. Each was kept only if at least 3 km from every one kept before it.

**Result:** 104 starting neighbourhoods in 24 squares of 10 km.

- Of the 258 km² the map marks as homes, 74% lies within 2 km of a starting point, and none is more than 5.7 km from one. The map does not mark every home, so this is a guide.
- Of all built-up land, including industry and the airport, 74% lies within 2 km, and none is more than 5.7 km away.

The map file [bengaluru-origins.geojson](bengaluru-origins.geojson) shows the built-up area and every starting point. GitHub and [geojson.io](https://geojson.io) can display it.

## What to check

- Is each name one people in the city would recognise?
- Is any well-known part of the city missing, or is any point in the wrong place?
- Was a point moved onto an unsuitable road? The "Moved" column says how far.
- Names marked in the last column share a name with another point, or may not say where they are on their own.

Record the outcome here, with the date and your name, then run the pipeline again if anything changes.

## The list

| Name | Tagged as | Map record | Position, on the road | Square | Moved | Look closely |
| --- | --- | --- | --- | --- | --- | --- |
| Abbigere | quarter | [node/6319011641](https://www.openstreetmap.org/node/6319011641) | 13.07402, 77.52883 | n1w1 | 28 m |  |
| Adakamaranahalli | neighbourhood | [node/4407193214](https://www.openstreetmap.org/node/4407193214) | 13.06568, 77.44265 | n1w2 | 13 m |  |
| Akkipete | village | [node/2571438691](https://www.openstreetmap.org/node/2571438691) | 13.25058, 77.70107 | n3e1 | 17 m |  |
| Anagalapura | village | [node/420080581](https://www.openstreetmap.org/node/420080581) | 13.06891, 77.68220 | n1e1 | 17 m |  |
| Arkavathy Layout | suburb | [node/533581425](https://www.openstreetmap.org/node/533581425) | 13.06775, 77.62190 | n1e0 | 69 m |  |
| Atturu | quarter | [node/4142367865](https://www.openstreetmap.org/node/4142367865) | 13.10764, 77.56571 | n2e0 | 19 m |  |
| Bachchahalli | village | [node/3831355445](https://www.openstreetmap.org/node/3831355445) | 13.25281, 77.59398 | n3e0 | 18 m |  |
| Banashankari 6th Stage | suburb | [node/10233407655](https://www.openstreetmap.org/node/10233407655) | 12.88494, 77.51573 | s1w1 | 27 m |  |
| Banaswadi | suburb, well known | [node/443807287](https://www.openstreetmap.org/node/443807287) | 13.01422, 77.65186 | n0e1 | 7 m |  |
| Begihalli | village | [node/4431297020](https://www.openstreetmap.org/node/4431297020) | 12.79510, 77.61473 | s2e0 | 0 m |  |
| Bellanduru | suburb | [node/456016705](https://www.openstreetmap.org/node/456016705) | 12.92921, 77.67706 | n0e1 | 2 m |  |
| Bellikere | village | [node/2126388227](https://www.openstreetmap.org/node/2126388227) | 12.93038, 77.79699 | n0e2 | 8 m |  |
| Bidalapura | village | [node/3831355450](https://www.openstreetmap.org/node/3831355450) | 13.18717, 77.77562 | n2e2 | 3 m |  |
| Bikkanahalli Hosahalli | village | [node/4114865061](https://www.openstreetmap.org/node/4114865061) | 12.84790, 77.76482 | s1e2 | 11 m |  |
| Bommasandra | suburb, well known | [node/1192792025](https://www.openstreetmap.org/node/1192792025) | 12.81618, 77.69153 | s2e1 | 11 m |  |
| Brookefield | quarter, well known | [node/378717492](https://www.openstreetmap.org/node/378717492) | 12.96554, 77.71799 | n0e1 | 37 m |  |
| C V Raman Nagar | suburb, well known | [node/628634429](https://www.openstreetmap.org/node/628634429) | 12.98565, 77.66489 | n0e1 | 9 m |  |
| Channaveeraiahna Palya | hamlet | [node/14295442015](https://www.openstreetmap.org/node/14295442015) | 12.87430, 77.48672 | s1w1 | 13 m |  |
| Chikkajala | village, well known | [node/2611179244](https://www.openstreetmap.org/node/2611179244) | 13.17063, 77.63462 | n2e0 | 34 m |  |
| Chikkanayakanahalli | suburb | [node/2301140139](https://www.openstreetmap.org/node/2301140139) | 12.89220, 77.69423 | s1e1 | 16 m |  |
| Chokkanahalli | village | [node/565301359](https://www.openstreetmap.org/node/565301359) | 13.11358, 77.68748 | n2e1 | 42 m |  |
| Chokkenahalli | village | [node/2457605911](https://www.openstreetmap.org/node/2457605911) | 13.18337, 77.53952 | n2w1 | 13 m |  |
| Dandupalya | village | [node/2431022998](https://www.openstreetmap.org/node/2431022998) | 13.07453, 77.81145 | n1e2 | 7 m |  |
| Devaganahalli | village | [node/2471153226](https://www.openstreetmap.org/node/2471153226) | 13.25328, 77.64872 | n3e1 | 26 m |  |
| Dodda Cheemanahalli | village | [node/13087212628](https://www.openstreetmap.org/node/13087212628) | 13.24617, 77.62124 | n3e0 | 9 m |  |
| Dommasandra | village, well known | [node/1613170636](https://www.openstreetmap.org/node/1613170636) | 12.87774, 77.75348 | s1e2 | 3 m |  |
| Dr. Shivaram Karanth Layout | suburb | [node/10233407653](https://www.openstreetmap.org/node/10233407653) | 13.10268, 77.52995 | n1w1 | 11 m |  |
| Electronics City Phase 1 | quarter | [node/459501900](https://www.openstreetmap.org/node/459501900) | 12.84975, 77.66517 | s1e1 | 23 m |  |
| Garudacharpalya | neighbourhood, well known | [node/1457440309](https://www.openstreetmap.org/node/1457440309) | 12.99332, 77.70047 | n0e1 | 13 m |  |
| Gongadipura | neighbourhood | [node/11745822081](https://www.openstreetmap.org/node/11745822081) | 12.97627, 77.45773 | n0w1 | 31 m |  |
| Gottigere | suburb, well known | [node/5005237328](https://www.openstreetmap.org/node/5005237328) | 12.85665, 77.58775 | s1e0 | 13 m |  |
| Halasuru | suburb, well known | [node/1453825863](https://www.openstreetmap.org/node/1453825863) | 12.97783, 77.62466 | n0e0 | 6 m |  |
| Harohalli | village | [node/1615783218](https://www.openstreetmap.org/node/1615783218) | 12.95745, 77.78615 | n0e2 | 16 m |  |
| HBR Layout | suburb | [node/4531677090](https://www.openstreetmap.org/node/4531677090) | 13.03195, 77.62822 | n1e0 | 16 m |  |
| Hebbal | suburb, well known | [node/529277252](https://www.openstreetmap.org/node/529277252) | 13.03823, 77.59183 | n1e0 | 8 m |  |
| Hegganahalli | quarter | [node/10272690554](https://www.openstreetmap.org/node/10272690554) | 13.00373, 77.51281 | n0w1 | 19 m | Same name as another starting point |
| Hegganahalli | village | [node/3831355867](https://www.openstreetmap.org/node/3831355867) | 13.21875, 77.61024 | n3e0 | 21 m | Same name as another starting point |
| Hollywood Town | neighbourhood | [node/13459669164](https://www.openstreetmap.org/node/13459669164) | 13.20814, 77.63579 | n3e0 | 11 m |  |
| HSR Layout | suburb, well known | [node/456016994](https://www.openstreetmap.org/node/456016994) | 12.91143, 77.63886 | s1e0 | 21 m |  |
| Hunasamaranahalli | suburb, well known | [node/1701916545](https://www.openstreetmap.org/node/1701916545) | 13.14394, 77.61909 | n2e0 | 9 m |  |
| Huskuru | village | [node/1872737464](https://www.openstreetmap.org/node/1872737464) | 13.06147, 77.76290 | n1e2 | 17 m |  |
| Huvinayakanahalli | village | [node/2461754533](https://www.openstreetmap.org/node/2461754533) | 13.14791, 77.68968 | n2e1 | 3 m |  |
| Jayanagar 1st Block | quarter | [relation/17252536](https://www.openstreetmap.org/relation/17252536) | 12.93930, 77.58665 | n0e0 | 17 m |  |
| JP Nagar | suburb, well known | [node/429853335](https://www.openstreetmap.org/node/429853335) | 12.90952, 77.58660 | s1e0 | 19 m |  |
| Judicial Layout | quarter | [node/960240551](https://www.openstreetmap.org/node/960240551) | 13.08378, 77.58605 | n1e0 | 1 m | Same name as another starting point |
| Judicial Layout | neighbourhood | [node/14078904901](https://www.openstreetmap.org/node/14078904901) | 12.86605, 77.53741 | s1w1 | 11 m | Same name as another starting point |
| Kachamaranahalli | quarter | [node/833667754](https://www.openstreetmap.org/node/833667754) | 12.91242, 77.73282 | s1e2 | 11 m |  |
| Kada Sonappana Halli | hamlet | [node/2470198740](https://www.openstreetmap.org/node/2470198740) | 13.09887, 77.66407 | n1e1 | 11 m |  |
| Kadathanamale | village | [node/12043756140](https://www.openstreetmap.org/node/12043756140) | 13.20971, 77.54573 | n3w1 | 20 m |  |
| Kadugodi | suburb | [node/1459473105](https://www.openstreetmap.org/node/1459473105) | 12.99852, 77.76096 | n0e2 | 6 m |  |
| Kalkere | neighbourhood | [node/440680091](https://www.openstreetmap.org/node/440680091) | 13.03506, 77.67371 | n1e1 | 11 m |  |
| Kannamangala | village | [node/2471198638](https://www.openstreetmap.org/node/2471198638) | 13.21521, 77.66685 | n3e1 | 14 m |  |
| Kengeri | suburb | [node/458104498](https://www.openstreetmap.org/node/458104498) | 12.92293, 77.48428 | s1w1 | 5 m |  |
| Khajisonnenahalli | village | [node/1687330222](https://www.openstreetmap.org/node/1687330222) | 13.03393, 77.76964 | n1e2 | 12 m |  |
| Kodichikkanahalli | neighbourhood | [node/7617355938](https://www.openstreetmap.org/node/7617355938) | 12.89673, 77.61255 | s1e0 | 14 m |  |
| Kodihalli | quarter | [node/347262164](https://www.openstreetmap.org/node/347262164) | 12.96287, 77.64772 | n0e1 | 20 m |  |
| Konanakunte | suburb, well known | [node/7236242195](https://www.openstreetmap.org/node/7236242195) | 12.87919, 77.56971 | s1e0 | 12 m |  |
| Koramangala | suburb | [node/429918282](https://www.openstreetmap.org/node/429918282) | 12.93582, 77.62399 | n0e0 | 14 m |  |
| Kothanur | quarter | [node/411430090](https://www.openstreetmap.org/node/411430090) | 13.06142, 77.64939 | n1e1 | 7 m |  |
| Kudlu | suburb | [node/3305446529](https://www.openstreetmap.org/node/3305446529) | 12.88910, 77.65561 | s1e1 | 21 m |  |
| Kuduregere | village | [node/4412006899](https://www.openstreetmap.org/node/4412006899) | 13.18590, 77.60965 | n2e0 | 1 m |  |
| Kumbalagodu 2nd Phase | suburb | [way/1264394265](https://www.openstreetmap.org/way/1264394265) | 12.88723, 77.44327 | s1w2 | 46 m |  |
| Kutaganahalli | village | [node/2485140699](https://www.openstreetmap.org/node/2485140699) | 12.88869, 77.80187 | s1e2 | 24 m |  |
| Manchappanahalli | village | [node/2126355307](https://www.openstreetmap.org/node/2126355307) | 13.14139, 77.72622 | n2e1 | 16 m |  |
| Manduru | village | [node/1883718496](https://www.openstreetmap.org/node/1883718496) | 13.08154, 77.73701 | n1e2 | 13 m |  |
| Maragondanahalli | village | [node/2458158716](https://www.openstreetmap.org/node/2458158716) | 13.20353, 77.57621 | n3e0 | 15 m |  |
| Marasandra | village | [node/597061740](https://www.openstreetmap.org/node/597061740) | 13.09950, 77.71474 | n1e1 | 12 m |  |
| Muthkuru | village | [node/4403238610](https://www.openstreetmap.org/node/4403238610) | 13.15649, 77.50865 | n2w1 | 16 m |  |
| Mylanahalli | village | [node/2452399527](https://www.openstreetmap.org/node/2452399527) | 13.18587, 77.69679 | n2e1 | 11 m |  |
| Mylappanahalli | hamlet | [node/11934393143](https://www.openstreetmap.org/node/11934393143) | 13.13719, 77.53539 | n2w1 | 22 m |  |
| Nadaprabhu Kempegowda Layout | suburb | [node/12817175844](https://www.openstreetmap.org/node/12817175844) | 12.91886, 77.45166 | s1w2 | 25 m |  |
| Nagasandra | suburb | [node/12806337002](https://www.openstreetmap.org/node/12806337002) | 13.04099, 77.50025 | n1w1 | 20 m |  |
| Narayanaghatta | village | [node/3335797573](https://www.openstreetmap.org/node/3335797573) | 12.83649, 77.72603 | s2e1 | 3 m |  |
| NeoTown | neighbourhood | [node/12450827690](https://www.openstreetmap.org/node/12450827690) | 12.82212, 77.66060 | s2e1 | 6 m |  |
| Neriga | village, well known | [node/2127078561](https://www.openstreetmap.org/node/2127078561) | 12.91183, 77.77653 | s1e2 | 7 m |  |
| Panathur | suburb | [node/1615767014](https://www.openstreetmap.org/node/1615767014) | 12.93515, 77.70472 | n0e1 | 4 m |  |
| Papareddypalya | neighbourhood | [node/14030669601](https://www.openstreetmap.org/node/14030669601) | 12.97463, 77.50782 | n0w1 | 12 m |  |
| Peenya | suburb, well known | [node/3305850521](https://www.openstreetmap.org/node/3305850521) | 13.03294, 77.52732 | n1w1 | 1 m |  |
| Pettanahalli | village | [node/3831355885](https://www.openstreetmap.org/node/3831355885) | 13.05046, 77.79176 | n1e2 | 3 m |  |
| Prakruthi Nagar | neighbourhood | [node/11880637076](https://www.openstreetmap.org/node/11880637076) | 13.09789, 77.61563 | n1e0 | 12 m |  |
| Prestige Shantiniketan | neighbourhood | [way/1306885067](https://www.openstreetmap.org/way/1306885067) | 12.99229, 77.72902 | n0e1 | 2 m |  |
| Rajajinagar | suburb, well known | [node/429857523](https://www.openstreetmap.org/node/429857523) | 12.98842, 77.55489 | n0e0 | 21 m |  |
| Rajarajeshwari Nagar | suburb, well known | [node/447063719](https://www.openstreetmap.org/node/447063719) | 12.92770, 77.51560 | n0w1 | 30 m |  |
| Ramanahalli | village | [node/2126334795](https://www.openstreetmap.org/node/2126334795) | 13.18214, 77.74620 | n2e2 | 5 m |  |
| Richards Town | quarter | [node/430051519](https://www.openstreetmap.org/node/430051519) | 13.00449, 77.61716 | n0e0 | 30 m |  |
| Richmond Town | suburb, well known | [node/5164714917](https://www.openstreetmap.org/node/5164714917) | 12.96342, 77.60119 | n0e0 | 45 m |  |
| Shettigere Chikkajala | village | [node/2452397850](https://www.openstreetmap.org/node/2452397850) | 13.17962, 77.66571 | n2e1 | 18 m |  |
| Southe Gowdanahalli | village | [node/1883718553](https://www.openstreetmap.org/node/1883718553) | 13.23144, 77.73121 | n3e1 | 6 m |  |
| Suryanagar Phase 2 | suburb | [node/10235931761](https://www.openstreetmap.org/node/10235931761) | 12.77319, 77.68654 | s2e1 | 12 m |  |
| TC Palya | suburb | [node/12047214010](https://www.openstreetmap.org/node/12047214010) | 13.02245, 77.70572 | n1e1 | 18 m |  |
| Thathanuru | village | [node/1872643712](https://www.openstreetmap.org/node/1872643712) | 12.91577, 77.82494 | s1e3 | 28 m |  |
| Timmasandra | village | [node/2456816605](https://www.openstreetmap.org/node/2456816605) | 13.17150, 77.58122 | n2e0 | 32 m |  |
| Upkar Residency Layout | neighbourhood | [node/14046562319](https://www.openstreetmap.org/node/14046562319) | 12.96141, 77.48336 | n0w1 | 4 m |  |
| Uttarahalli | suburb | [node/573534505](https://www.openstreetmap.org/node/573534505) | 12.90554, 77.54563 | s1w1 | 10 m |  |
| Varthur | suburb, well known | [node/833667967](https://www.openstreetmap.org/node/833667967) | 12.94081, 77.74698 | n0e2 | 18 m |  |
| Vasanth Nagar | suburb, well known | [node/461755226](https://www.openstreetmap.org/node/461755226) | 12.99214, 77.59146 | n0e0 | 4 m |  |
| Vidyaranyapura | suburb, well known | [node/308715244](https://www.openstreetmap.org/node/308715244) | 13.07667, 77.55764 | n1e0 | 10 m |  |
| Vijaya Nagar | suburb | [node/429857524](https://www.openstreetmap.org/node/429857524) | 12.96641, 77.53538 | n0w1 | 3 m |  |
| Virgonagar | neighbourhood | [node/2126383127](https://www.openstreetmap.org/node/2126383127) | 13.03279, 77.73495 | n1e2 | 38 m |  |
| Whitefield | suburb, well known | [node/377219489](https://www.openstreetmap.org/node/377219489) | 12.96959, 77.74974 | n0e2 | 5 m |  |
| Yadiyurappa Nagara | neighbourhood | [node/11163238064](https://www.openstreetmap.org/node/11163238064) | 13.15148, 77.56077 | n2e0 | 7 m |  |
| Yelenahalli | neighbourhood | [node/1472934965](https://www.openstreetmap.org/node/1472934965) | 12.86692, 77.61590 | s1e0 | 1 m |  |
| Yerrappanahalli | village | [node/2126334829](https://www.openstreetmap.org/node/2126334829) | 13.21714, 77.70271 | n3e1 | 16 m |  |
| Yeswanthpur | suburb, well known | [node/445363393](https://www.openstreetmap.org/node/445363393) | 13.02215, 77.55302 | n1e0 | 8 m |  |
