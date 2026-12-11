![Faultlight editorial cover: an imagined cross-section of a tectonic slab](docs/faultlight-banner.webp)

# Faultlight

**An interactive atlas of the shapes earthquakes make.**

Faultlight turns 23,562 USGS ComCat earthquake records into an interactive globe, annual timeline, and cross-sections of Japan, Tonga–Kermadec, and the Andes. Rotate the globe, filter by depth or magnitude, reveal the record year by year, and open any selected event in the original USGS catalog.

## In the atlas

The controls are part of the figure: **Orbit** rotates the globe continuously, **Play** reveals the years, and the landmark timeline flies to an actual catalog event. Selecting a point in a plate section moves the globe to that quake. All play controls are opt-in; the app respects reduced motion settings.

![The Pacific globe and annual timeline in the paper atlas](docs/globe.webp)

![Tonga depth section showing the descending band of earthquakes](docs/depth-section.webp)

## Three things to look for

- **Deep earthquakes are geographically concentrated.** In this sample, 759 of 1,425 origins at 300 km or deeper fall inside the Fiji–Tonga window bounded by 27°S–12°S and 174°E–170°W. The rectangle crosses the date line.
- **A depth section explains the dots that a globe can’t.** In some subduction zones, event origins trace an inclined band of a descending slab. That is an observation of seismicity, not a directly imaged slab surface.
- **Antarctica looks different.** Only two earthquake records in this M5.5+ extract fall south of 70°S. The catalog’s threshold, observation network, and time window all matter; that count is not proof of no Antarctic seismic activity.

## Run locally

With Node 22+ for tests and Python 3 for serving:

```sh
npm test
npm start
```

Then open `http://localhost:8080`. The site is dependency-free, static, and downloads its bundled dataset. It makes no live mapping or earthquake API calls and does not need a key. Official event links open on the USGS site.

## Sources and limits

- [USGS ComCat](https://earthquake.usgs.gov/data/comcat/) and its [FDSN Event Web Service](https://earthquake.usgs.gov/fdsnws/event/1/). A fixed extract of events classified as earthquakes, reported magnitude 5.5 or greater, from 1976-01-01 through 2025-12-31 (UTC). Magnitudes are the catalog’s preferred values and are not necessarily a single magnitude scale. Data may be revised after the snapshot date.
- [USGS on earthquake depth and its significance](https://www.usgs.gov/programs/earthquake-hazards/determining-depth-earthquake), including inclined Wadati–Benioff zones. A reported depth can be uncertain or fixed during location estimation. Negative reported values may occur with the source's chosen vertical reference; the globe color still treats them as shallow.
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) public-domain map geometry.
- Coverage changes over time, aftershocks are included, and the front of the globe hides the far side. A cross-section includes only the corridor and time/magnitude filters shown. Faultlight is not a warning service, forecast, or risk assessment.

`dist/data/catalog.json` describes the included public snapshot. Each shard uses the same ordered columns as the manifest. Use the site's **Download the catalog extract** button to reconstruct one JSON file.

See [the reproducible methodology](docs/METHODOLOGY.md) for source counts, snapshot checks and map processing. The cover is an illustration, not a measured cross-section.
