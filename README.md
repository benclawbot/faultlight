![Faultlight The Fold opening vista: global earthquakes on the Pacific chart](docs/faultlight-banner.webp)

# Faultlight / The Fold

**Half the deep quakes. One window.**

Faultlight is an interactive map and depth section of 23,562 earthquakes cataloged by the USGS from 1976 through 2025 (M5.5+). The Pacific opens flat so you can see the pattern. **Fold into depth** to follow the same earthquakes from their epicenters down to their reported origins.

- Start with Tonga. In this catalog, **759 of the 1,425** earthquakes at least 300 km deep occur within the Fiji–Tonga rectangle shown on the map. The cross-section uses a separate, 400 km-wide corridor.
- Compare Tonga, Japan and the Andes. Scrub the fold or the year range. Filter by depth and magnitude, select a plotted event, and open its original USGS record.
- All data and geography ship locally. There is no paid API, account requirement in the code, telemetry, or live warning feed.

## The fold in action

![Desktop view: selected Fiji earthquake linked back to its map point from the 700 km ruler](docs/folded-section.webp)

[Phone layout capture](docs/phone-section.webp)

Switch between **Pacific** and **World** on the map. The choice is retained when you fold and unfold. The animation is optional and respects reduced-motion preferences; all filtering and event selection work through the keyboard.

## Run locally

Use Node.js 22+ for tests and Python 3 for the static server:

```sh
npm test
npm run smoke
npm start
```

Open `http://localhost:8080`. Served modules require HTTP; opening the HTML from a file browser is not enough.

## Sources and reproduction

- [USGS Earthquake Catalog FDSN API](https://earthquake.usgs.gov/fdsnws/event/1/) and [USGS on determining earthquake depth](https://www.usgs.gov/programs/earthquake-hazards/determining-depth-earthquake).
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) public-domain land geometry.
- [Catalog methods, source filtering, and local verification](docs/METHODOLOGY.md).
- [Astra's design brief](docs/creative-brief.md), the specification for this clean rebuild.

An origin and its depth are estimates, not a direct picture of a tectonic plate. Some reported depths are fixed or poorly constrained. Catalog coverage changes; this is a historical extract, not a forecast or hazard assessment. Preset sections show only events within their indicated corridor and date/magnitude/depth filters.

The previous paper atlas remains available in [its original source snapshot](https://github.com/benclawbot/faultlight/tree/1b4e1f0ac900d33ccd72252abad1a13313a739cc).
