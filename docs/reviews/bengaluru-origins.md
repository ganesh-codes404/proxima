# Starting neighbourhoods for Bengaluru: review

Made by the pipeline (`pipeline/`, step `origins`) from OpenStreetMap data and the Global Human Settlement Layer. **Not yet reviewed.**

## How they were chosen

1. **The city:** the urban centre that holds the city's point, in the European Commission's Global Human Settlement Layer for 2020 (GHS-SMOD R2023A, CC BY 4.0). An urban centre is 1 km cells with at least 1,500 people per km², in a cluster of at least 50,000 people, with gaps filled. Cells that are at least half built-up can be added. This is the definition the UN Statistical Commission endorsed in 2020. It covers 919 km².
2. **Candidates:** every named place inside it tagged suburb, quarter, neighbourhood, village, hamlet: 1278. Villages and hamlets count because the city has grown around them. Left out: 88 with no name and 2610 outside the urban centre, within 60 km of the city's point.
3. **Moved to a road:** each candidate was moved to the nearest road a car can use. 0 had no road nearby and were dropped.
4. **Spaced out:** places with a Wikidata or Wikipedia link first, as a sign that people know the name, then in the order suburb, quarter, neighbourhood, village, hamlet, nearer the centre first. Each was kept only if at least 3 km from every one kept before it.

**Result:** 72 starting neighbourhoods in 18 squares of 10 km.

- Of the urban centre, 77% lies within 2 km of a starting point, and none of it is more than 5.4 km from one.

The map file [bengaluru-origins.geojson](bengaluru-origins.geojson) shows the urban centre and every starting point. GitHub and [geojson.io](https://geojson.io) can display it.

## What to check

- Is each name one people in the city would recognise?
- Is any well-known part of the city missing, or is any point in the wrong place?
- Was a point moved onto an unsuitable road? The "Moved" column says how far.
- Names marked in the last column share a name with another point, or may not say where they are on their own.

Record the outcome here, with the date and your name, then run the pipeline again if anything changes.

## The list

| Name | Tagged as | Map record | Position, on the road | Square | Moved | Look closely |
| --- | --- | --- | --- | --- | --- | --- |
| 2nd Block | quarter | [node/13649823145](https://www.openstreetmap.org/node/13649823145) | 12.96287, 77.45987 | n0w1 | 9 m |  |
| Abbigere | quarter | [node/6319011641](https://www.openstreetmap.org/node/6319011641) | 13.07402, 77.52883 | n1w1 | 28 m |  |
| Adakamaranahalli | neighbourhood | [node/4407193214](https://www.openstreetmap.org/node/4407193214) | 13.06568, 77.44265 | n1w2 | 13 m |  |
| Aluru | village | [node/3292215327](https://www.openstreetmap.org/node/3292215327) | 13.08560, 77.46528 | n1w1 | 23 m |  |
| Arkavathy Layout | suburb | [node/533581425](https://www.openstreetmap.org/node/533581425) | 13.06775, 77.62190 | n1e0 | 69 m |  |
| Atturu | quarter | [node/4142367865](https://www.openstreetmap.org/node/4142367865) | 13.10764, 77.56571 | n2e0 | 19 m |  |
| Banaswadi | suburb, well known | [node/443807287](https://www.openstreetmap.org/node/443807287) | 13.01422, 77.65186 | n0e1 | 7 m |  |
| Bandenallasandra | village | [node/4436681190](https://www.openstreetmap.org/node/4436681190) | 12.79369, 77.65093 | s2e1 | 16 m |  |
| Beguru | suburb, well known | [node/3336377110](https://www.openstreetmap.org/node/3336377110) | 12.87467, 77.62289 | s1e0 | 19 m |  |
| Bellanduru | suburb | [node/456016705](https://www.openstreetmap.org/node/456016705) | 12.92921, 77.67706 | n0e1 | 2 m |  |
| Bommasandra | suburb, well known | [node/1192792025](https://www.openstreetmap.org/node/1192792025) | 12.81618, 77.69153 | s2e1 | 11 m |  |
| Brookefield | quarter, well known | [node/378717492](https://www.openstreetmap.org/node/378717492) | 12.96554, 77.71799 | n0e1 | 37 m |  |
| Byatarayanapura | neighbourhood | [node/9851292486](https://www.openstreetmap.org/node/9851292486) | 13.06669, 77.59182 | n1e0 | 16 m |  |
| C V Raman Nagar | suburb, well known | [node/628634429](https://www.openstreetmap.org/node/628634429) | 12.98565, 77.66489 | n0e1 | 9 m |  |
| Chamarajapete | suburb | [node/429853694](https://www.openstreetmap.org/node/429853694) | 12.95826, 77.56292 | n0e0 | 18 m |  |
| Channenahalli | hamlet | [node/4401556760](https://www.openstreetmap.org/node/4401556760) | 12.97672, 77.42914 | n0w2 | 22 m |  |
| Chikka Banavara | suburb, well known | [node/2289167450](https://www.openstreetmap.org/node/2289167450) | 13.08002, 77.50177 | n1w1 | 42 m |  |
| Chikkajala | village, well known | [node/2611179244](https://www.openstreetmap.org/node/2611179244) | 13.17063, 77.63462 | n2e0 | 34 m |  |
| Chikkalasandra | quarter, well known | [node/3417117772](https://www.openstreetmap.org/node/3417117772) | 12.91204, 77.54761 | s1e0 | 17 m |  |
| Dr. Shivaram Karanth Layout | suburb | [node/10233407653](https://www.openstreetmap.org/node/10233407653) | 13.10268, 77.52995 | n1w1 | 11 m |  |
| Ejipura | quarter, well known | [node/429921855](https://www.openstreetmap.org/node/429921855) | 12.94524, 77.62754 | n0e0 | 7 m |  |
| Electronics City Phase 1 | quarter | [node/459501900](https://www.openstreetmap.org/node/459501900) | 12.84975, 77.66517 | s1e1 | 23 m |  |
| Gangadharanapalya | village | [node/4403238607](https://www.openstreetmap.org/node/4403238607) | 13.12083, 77.38595 | n2w2 | 24 m |  |
| Ganigarapalya | neighbourhood | [node/12508633929](https://www.openstreetmap.org/node/12508633929) | 12.87335, 77.53171 | s1w1 | 17 m |  |
| Gantiganahalli | village | [node/10083261482](https://www.openstreetmap.org/node/10083261482) | 13.14434, 77.58908 | n2e0 | 18 m |  |
| Garudacharpalya | neighbourhood, well known | [node/1457440309](https://www.openstreetmap.org/node/1457440309) | 12.99332, 77.70047 | n0e1 | 13 m |  |
| Gottigere | suburb, well known | [node/5005237328](https://www.openstreetmap.org/node/5005237328) | 12.85665, 77.58775 | s1e0 | 13 m |  |
| Halanayakanahalli | neighbourhood | [node/12432287595](https://www.openstreetmap.org/node/12432287595) | 12.90066, 77.68771 | s1e1 | 14 m |  |
| Halasuru | suburb, well known | [node/1453825863](https://www.openstreetmap.org/node/1453825863) | 12.97783, 77.62466 | n0e0 | 6 m |  |
| Harappanahalli | village | [node/4431297028](https://www.openstreetmap.org/node/4431297028) | 12.79045, 77.62266 | s2e0 | 4 m |  |
| HBR Layout | suburb | [node/4531677090](https://www.openstreetmap.org/node/4531677090) | 13.03195, 77.62822 | n1e0 | 16 m |  |
| Hebbal | suburb, well known | [node/529277252](https://www.openstreetmap.org/node/529277252) | 13.03823, 77.59183 | n1e0 | 8 m |  |
| Herohalli | suburb, well known | [node/4401556766](https://www.openstreetmap.org/node/4401556766) | 12.99145, 77.48698 | n0w1 | 24 m |  |
| HSR Layout | suburb, well known | [node/456016994](https://www.openstreetmap.org/node/456016994) | 12.91143, 77.63886 | s1e0 | 21 m |  |
| Hunasamaranahalli | suburb, well known | [node/1701916545](https://www.openstreetmap.org/node/1701916545) | 13.14394, 77.61909 | n2e0 | 9 m |  |
| Iggaluru | neighbourhood | [node/3335797567](https://www.openstreetmap.org/node/3335797567) | 12.78690, 77.70482 | s2e1 | 7 m |  |
| JP Nagar | suburb, well known | [node/429853335](https://www.openstreetmap.org/node/429853335) | 12.90952, 77.58660 | s1e0 | 19 m |  |
| K. Channasandra | quarter | [node/2474952651](https://www.openstreetmap.org/node/2474952651) | 13.04001, 77.67956 | n1e1 | 7 m |  |
| Kadugodi | suburb | [node/1459473105](https://www.openstreetmap.org/node/1459473105) | 12.99852, 77.76096 | n0e2 | 6 m |  |
| Kamalanagara | quarter | [node/7658427995](https://www.openstreetmap.org/node/7658427995) | 12.99654, 77.52815 | n0w1 | 9 m |  |
| Kempalinganahalli | village | [node/3833996525](https://www.openstreetmap.org/node/3833996525) | 13.09506, 77.37433 | n1w2 | 0 m |  |
| KG Lakkenahalli | neighbourhood | [node/14295480862](https://www.openstreetmap.org/node/14295480862) | 13.01615, 77.45703 | n0w1 | 44 m |  |
| Konanakunte | suburb, well known | [node/7236242195](https://www.openstreetmap.org/node/7236242195) | 12.87919, 77.56971 | s1e0 | 12 m |  |
| Kothanur | quarter | [node/411430090](https://www.openstreetmap.org/node/411430090) | 13.06142, 77.64939 | n1e1 | 7 m |  |
| Kudlu | suburb | [node/3305446529](https://www.openstreetmap.org/node/3305446529) | 12.88910, 77.65561 | s1e1 | 21 m |  |
| Madhavara | suburb | [node/503002366](https://www.openstreetmap.org/node/503002366) | 13.05341, 77.47267 | n1w1 | 40 m |  |
| Murugeshpalaya | quarter | [node/513660180](https://www.openstreetmap.org/node/513660180) | 12.95607, 77.65753 | n0e1 | 8 m |  |
| Nagasandra | suburb | [node/12806337002](https://www.openstreetmap.org/node/12806337002) | 13.04099, 77.50025 | n1w1 | 20 m |  |
| Navrathna Agrahara | village | [node/11518309802](https://www.openstreetmap.org/node/11518309802) | 13.19974, 77.63494 | n3e0 | 16 m |  |
| NeoTown | neighbourhood | [node/12450827690](https://www.openstreetmap.org/node/12450827690) | 12.82212, 77.66060 | s2e1 | 6 m |  |
| Peenya | suburb, well known | [node/3305850521](https://www.openstreetmap.org/node/3305850521) | 13.03294, 77.52732 | n1w1 | 1 m |  |
| Prestige Shantiniketan | neighbourhood | [way/1306885067](https://www.openstreetmap.org/way/1306885067) | 12.99229, 77.72902 | n0e1 | 2 m |  |
| Rajajinagar | suburb, well known | [node/429857523](https://www.openstreetmap.org/node/429857523) | 12.98842, 77.55489 | n0e0 | 21 m |  |
| Rajarajeshwari Nagar | suburb, well known | [node/447063719](https://www.openstreetmap.org/node/447063719) | 12.92770, 77.51560 | n0w1 | 30 m |  |
| Razak Palya | neighbourhood | [node/11547019657](https://www.openstreetmap.org/node/11547019657) | 13.14943, 77.65878 | n2e1 | 11 m |  |
| Richards Town | quarter | [node/430051519](https://www.openstreetmap.org/node/430051519) | 13.00449, 77.61716 | n0e0 | 30 m |  |
| Richmond Town | suburb, well known | [node/5164714917](https://www.openstreetmap.org/node/5164714917) | 12.96342, 77.60119 | n0e0 | 45 m |  |
| Samethanahalli | village | [node/1872737419](https://www.openstreetmap.org/node/1872737419) | 12.97932, 77.79077 | n0e2 | 6 m |  |
| Sir MV Layout | suburb | [relation/17168141](https://www.openstreetmap.org/relation/17168141) | 12.94972, 77.48505 | n0w1 | 38 m |  |
| TC Palya | suburb | [node/12047214010](https://www.openstreetmap.org/node/12047214010) | 13.02245, 77.70572 | n1e1 | 18 m |  |
| Thyagaraja Nagar | quarter, well known | [node/3305862536](https://www.openstreetmap.org/node/3305862536) | 12.93125, 77.56823 | n0e0 | 18 m |  |
| Timmasandra | village | [node/2456816605](https://www.openstreetmap.org/node/2456816605) | 13.17150, 77.58122 | n2e0 | 32 m |  |
| Vajarahalli | village | [node/5727554256](https://www.openstreetmap.org/node/5727554256) | 13.10186, 77.40606 | n1w2 | 21 m |  |
| Vasanth Nagar | suburb, well known | [node/461755226](https://www.openstreetmap.org/node/461755226) | 12.99214, 77.59146 | n0e0 | 4 m |  |
| Vidyaranyapura | suburb, well known | [node/308715244](https://www.openstreetmap.org/node/308715244) | 13.07667, 77.55764 | n1e0 | 10 m |  |
| Vijaya Nagar | suburb | [node/429857524](https://www.openstreetmap.org/node/429857524) | 12.96641, 77.53538 | n0w1 | 3 m |  |
| Vishvanathapura | village | [node/2456973243](https://www.openstreetmap.org/node/2456973243) | 13.18693, 77.55049 | n2e0 | 21 m |  |
| Waseem Layout | neighbourhood | [node/13391115175](https://www.openstreetmap.org/node/13391115175) | 13.10561, 77.62680 | n1e0 | 8 m |  |
| Whitefield | suburb, well known | [node/377219489](https://www.openstreetmap.org/node/377219489) | 12.96959, 77.74974 | n0e2 | 5 m |  |
| Yadiyurappa Nagara | neighbourhood | [node/11163238064](https://www.openstreetmap.org/node/11163238064) | 13.15148, 77.56077 | n2e0 | 7 m |  |
| Yelahanka | suburb, well known | [node/430143744](https://www.openstreetmap.org/node/430143744) | 13.10070, 77.59641 | n1e0 | 7 m |  |
| Yeswanthpur | suburb, well known | [node/445363393](https://www.openstreetmap.org/node/445363393) | 13.02215, 77.55302 | n1e0 | 8 m |  |
