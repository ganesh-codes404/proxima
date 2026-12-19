# How Cosmos decides

The rules are in [verdict.ts](../src/lib/verdict/verdict.ts). Every number below is a starting point, chosen by judgement. Compare verdicts with real skies, then change `RULES` and the tests together.

Each hour from 45 minutes after sunset to an hour before sunrise gets a grade.

| | Good | Mixed | Poor |
|---|---|---|---|
| Cloud | 30% or less | 31% to 60% | over 60% |
| Chance of rain | under 30% | 30% to 59% | 60% or more |
| Haze (aerosol optical depth) | under 0.6 | 0.6 to 1.19 | 1.2 or more |

An hour takes its worst grade.

- **Worth it:** two good hours in a row, starting before 1 am.
- **Maybe:** two good hours in a row, but only later, or two hours in a row before 1 am that are good or mixed.
- **Skip:** neither.
- **No verdict:** the forecast is missing or covers too little of the night. Cosmos never guesses.

The Moon does not change the verdict. A bright Moon is worth seeing, so Cosmos explains that it hides faint stars instead.

Haze forecasts reach about five days. After that Cosmos says haze is not known and judges on cloud and rain.
