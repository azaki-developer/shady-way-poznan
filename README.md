# Shady Way Poznań / Cieniem przez Poznań

A map that finds the walk with the most shade in Poznań, for any half hour between 07:00 and 20:00 on a clear day in June, July or August. English and Polish.

**Open the map: https://azaki-developer.github.io/shady-way-poznan/**

**The idea:** on 300 random walks of 0.5-2 km (straight line) at 16:00, allowing at most 2 extra minutes cut the total time in direct sun by 23%. The average walk became about 1 minute longer. (Model result for 28 June. July gives 23% too, August 26%.)

## What you can do
- Tap the map, search for a street, shop, gym, park or senior club, or use your location.
- Plan up to 4 stops, with the time you stay at each one, and come back to the start. The shade is calculated for the time when you will really be there.
- Get a round walk or a jogging loop of 20-60 minutes.
- Choose how much longer you accept to walk: 0, 2, 5 or 10 minutes.
- Choose a slow (3 km/h), normal (4.5 km/h) or jogging (8 km/h) pace, and avoid steps.
- Move the clock and see the shadows and the walk change.
- See which start time gives the least sun, and find the nearest shady park or bench in the shade.

## How it works
1. `pipeline/1_sun_on_paths.py`: 5,108 km of walking lines are cut into 282,399 pieces of up to 25 m. From 9 points on each piece, a ray goes towards the sun. If a building or a tree crown is in the way, the point is in shade. 27 times of day on 28 June, 15 July and 15 August 2026. The same is done for 9,349 benches.
2. `pipeline/2_pack_for_browser.py`: private ways are removed; the network, sun values, places and benches become small files. A visitor loads about 4 MB.
3. `pipeline/3_shadow_tiles.py`, `4_overviews.py`: the shadows as map tiles (218 MB for three months, but a visitor loads only what is on screen).
4. `docs/router.js`: A* search in the browser. Cost = walking time x (1 + aversion x share in sun when you arrive there). Several aversion values are tried; the walk with the least sun inside the time limit wins. With several stops, the time limit is for the whole trip. One more minute of walking must save at least 15 seconds of sun.

The website is in `docs/` (GitHub Pages needs this name). There is no route server. The start and the destination stay on the user's device.

## Checks
| Check | Result |
|---|---|
| Same shadow rule as UMEP Shadow Generator (2 m), three time windows, 60,000 places | correlation 0.999-1.000 |
| Final method against SOLWEIG shadows (1 m), 27 June, four areas, 23,221 values | correlation 0.905; sun or shade agrees for 91% |
| Shortest distances against SciPy Dijkstra, 100 trips | largest difference 0.0 m |
| 1,800 routes: time limit kept, never more sun than the shortest walk, no gaps | 0 errors |
| 50 trips with 4 stops and back, 58 round walks | 0 errors; round walks at most 3.3 min off a 30-minute goal |
| Quick search against a slow search with 60 aversion values, 80 trips | same quality |

The final method gives slightly less shade than UMEP at 2 m (6-8 points more sun). UMEP draws tree crowns a little too wide at this pixel size. For a health tool, promising too little shade is the safer error.

## Limits
- Three clear days, one per month. They are good for every summer: on the same date, the sun position changes by about 0.3° at most from year to year. New buildings and cut trees do need an update.
- No live weather. After 20:00 the shadows of 20:00 are used.
- No trams or buses.
- Benches come from OpenStreetMap; some are missing.
- **Not checked in the street yet.** All checks compare models with models.
- Heights are from September 2024. Newer buildings and cut trees are missing.
- Time at traffic lights is not included.
- On streets drawn as one line, the two pavements are not separated.
- Direct sun is the main part of heat stress on a clear day, but not all of it (wind, humidity, hot walls).

## Run it
`python -m http.server 8766 --directory docs`, then open http://localhost:8766. Tests: `node tests/test_router.mjs trips.json`, then `python tests/check_shortest.py trips.json`.

## Licence
The code is here to read. Please ask before you reuse it (see `LICENSE`). The path network, places and benches in `docs/data` come from OpenStreetMap and stay under the ODbL.

## Data and credits
Paths, places, benches: © OpenStreetMap contributors, ODbL. Heights: airborne laser scanning, GUGiK (geoportal.gov.pl). Background map: OpenFreeMap / OpenMapTiles. Map library: MapLibre GL JS (BSD-3). Font: Barlow (OFL).
Earlier tools with the same idea: Cool Walks (Barcelona, 2021), CoolWalks (arXiv 2405.01225), Cool Routes (Arizona State University, 2026).

## Who did what
Abdurrahman Zaki: the problem, the research behind it (shade modelling and street network of Poznań), the design brief, the decisions and the field check. The code was written with an AI coding assistant (Claude) from his brief and data. See `DECISIONS.md`.
