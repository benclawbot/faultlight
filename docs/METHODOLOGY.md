# Reading the Faultlight catalogue

**23,562 earthquakes · reported M ≥ 5.5 · 1 January 1976 through 31 December 2025 UTC.** Faultlight uses a fixed extract retrieved on 11 December 2026. It is neither a live feed nor a forecast.

## What each point represents

Each point is one earthquake in the [ANSS Comprehensive Earthquake Catalog (ComCat)](https://earthquake.usgs.gov/data/comcat/), maintained by the U.S. Geological Survey with contributions from seismic networks worldwide. The globe plots epicentres. A depth section shows estimated earthquake origins projected into a corridor, not a directly measured outline of a tectonic plate. A large rupture is represented by its origin, not the entire area that slipped.

The [FDSN Event Web Service](https://earthquake.usgs.gov/fdsnws/event/1/) supplied the preferred event parameters, without a network or contributing-catalogue filter. We requested `eventtype=earthquake`, `minmagnitude=5.5`, `format=csv` and `orderby=time-asc`. Each [annual query](https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&starttime=1976-01-01&endtime=1976-12-31T23%3A59%3A59.999&minmagnitude=5.5&eventtype=earthquake&orderby=time-asc) spans 1 January 00:00:00.000 through 31 December 23:59:59.999 UTC inclusive, below the service's 20,000-event limit. The extract includes 5,152 events at exactly M5.5. It does not remove aftershocks or pretend they are independent.

Stored records are ordered by origin time, then ID. Each tuple contains:

| Index | Field | Meaning |
| --- | --- | --- |
| 0 | epochMs | Origin time, milliseconds since 1970-01-01 UTC |
| 1, 2 | longitude, latitude | Decimal degrees, east and north positive |
| 3 | depthKm | Signed catalogue depth in kilometres |
| 4 | mag | Preferred reported magnitude, not necessarily moment magnitude |
| 5 | id | USGS event identifier, used to open the source record |
| 6 | place | Catalogue description, not a political boundary assignment |

See the [ComCat field definitions](https://earthquake.usgs.gov/data/comcat/data-eventterms.php/) for details. The exported rows retain source precision. Some labels in the interface round values for space.

## Checks and findings

The build validates all 50 years, ordering, event type, IDs, coordinates, time, depth and magnitude. No duplicate event IDs or exact duplicate time/location/depth/magnitude combinations were found. Independent queries to the [USGS count endpoint](https://earthquake.usgs.gov/fdsnws/event/1/count?starttime=1976-01-01&endtime=1985-12-31T23%3A59%3A59.999&minmagnitude=5.5&eventtype=earthquake) agreed with all five ten-year totals:

| UTC period | Records |
| --- | ---: |
| 1976–1985 | 3,961 |
| 1986–1995 | 4,931 |
| 1996–2005 | 4,844 |
| 2006–2015 | 5,242 |
| 2016–2025 | 4,584 |

The [USGS depth ranges](https://www.usgs.gov/programs/earthquake-hazards/determining-depth-earthquake) are applied without overlapping endpoints: 18,831 shallow (depth <70 km), 3,306 intermediate (70 to <300 km), and 1,425 deep (≥300 km).

- **Fiji–Tonga.** Of the deep events, 759 (53.3%) are in a rectangle from 174°E eastward across the date line to 170°W and 27°S to 12°S. The deepest record in this extract is [M5.5 at 700 km, southeast of Levuka](https://earthquake.usgs.gov/earthquakes/eventpage/usp0002m15). The [2018 Fiji earthquake](https://earthquake.usgs.gov/earthquakes/eventpage/us1000gcii) reached M8.2 at 600 km.
- **Far south.** Only the [Ross Sea](https://earthquake.usgs.gov/earthquakes/eventpage/usp0005ttt) and [Antarctica](https://earthquake.usgs.gov/earthquakes/eventpage/usp000jm6p) records fall strictly south of 70°S. Both are M5.5. This is a thresholded sample, not evidence of an inactive continent.
- **Magnitude.** Forty events reached M8 or greater. The largest reported magnitude is a tie: [Sumatra–Andaman, 2004](https://earthquake.usgs.gov/earthquakes/eventpage/official20041226005853450_30) and [Tōhoku, 2011](https://earthquake.usgs.gov/earthquakes/eventpage/official20110311054624120_30), both M9.1.

The regional summaries use rectangular windows, not country borders or section corridors. South and west bounds are inclusive; north and east are exclusive. Window counts describe the full snapshot and should not be compared directly with a filtered or projected section.

## Limits

- Network coverage, reporting methods and magnitude scales change with time and location. [The number of recorded earthquakes is not a direct measure of a trend in earthquake activity.](https://www.usgs.gov/faqs/why-are-we-having-so-many-or-so-few-earthquakes-has-naturally-occurring-earthquake-activity) ComCat can revise or merge records after publication.
- Depth estimates can be uncertain. Exactly 5,092 records report 10 km, and 3,331 report 33 km. [Depths may be fixed when poorly constrained](https://www.usgs.gov/faqs/why-do-so-many-earthquakes-occur-a-depth-10km); those peaks are not necessarily geological layers. Five reported depths are negative. We keep them as shallow events because [reference levels differ among networks](https://www.usgs.gov/faqs/what-reference-datum-used-earthquake-depths).
- Event counts do not measure felt intensity, damage, exposure or future risk. No real-time warning, risk assessment or navigation use is intended.

## Verification and rebuilding

Python 3.10+ is enough to verify the shipped manifest and its 14 shards locally. The same command accepts the JSON file exported by the app. It reconstructs the source payload, checks its SHA-256 and prints global, annual and regional statistics.

```sh
python3 scripts/build_catalogue.py --check dist/data/catalog.json
```

The original compact UTF-8 JSON payload, with one trailing newline, hashes to `7d3ba866aeabb9d5517889350740975767375853d84ee415feeab35237332d06`. This is a checksum of the normalized extract, not of the unmodified USGS CSV files.

To request a new snapshot, use a fresh directory, Python 3.10+ and curl. No API keys are needed. The first command fetches 50 annual CSVs, five independent decade counts, and the pinned map sources. The next two create the site's serving format without overwriting the published files.

```sh
python3 scripts/build_catalogue.py --out fresh --maps
python3 scripts/shard.py fresh/events.json fresh/site-data
python3 scripts/pack_land.py fresh/land50.geojson fresh/site-data/land.geojson
```

The results may differ because the catalogue is revised and the extraction date is recorded. Review the new summary, source links and annotations before publishing. The checker intentionally recognizes the 2026-12-11 release; update its expected checksum only after review. Temporary downloads are discarded unless a private cache directory is supplied.

## Sources and reuse

**Earthquakes:** Credit: U.S. Geological Survey, ANSS Comprehensive Earthquake Catalog and contributing seismic networks. [USGS credits and reuse](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) distinguish USGS-produced public-domain data in the U.S. from third-party materials. This independent visualization is not endorsed by USGS.

**Land:** [Natural Earth, 1:50 million](https://github.com/nvkelso/natural-earth-vector/blob/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_50m_land.geojson), [public domain](https://www.naturalearthdata.com/about/terms-of-use/). The build rounds coordinates, simplifies rings and omits very small polygons to keep the globe lightweight. Coastlines are for geographic context, not precise measurement.
