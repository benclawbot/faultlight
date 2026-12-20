![Actual browser render: a curved slice of the Pacific floats above the atlas paper](docs/lapis-banner.webp)

# Faultlight / Turn the Pacific sideways

![Faultlight · Project House](assets/project-house-research-hero.webp)


An interactive seismology exhibit. Pull a slice of the Pacific out of a lapis globe, turn it sideways, and watch the surface marks settle at their reported earthquake depths. The same events survive the gesture.

- Start with **Fiji–Tonga**, where 759 of 1,425 earthquakes at least 300 km deep in this catalog fall inside a single rectangle that crosses the dateline. The displayed cross-section uses a separate 400 km-wide corridor.
- Drag **Pull to see beneath** or press the button. Pause halfway, reverse, tap a quake, and follow its original USGS record. Compare Tonga, Japan and the Andes using one depth scale, or rotate the world view.
- The [complete Fold atlas](dist/archive/) retains year, depth and magnitude filters. The [original Paper Atlas](dist/paper-atlas/) retains its globe and timeline. Both can be opened from the working exhibit.
- All data is bundled. There is no paid API, analytics, or live warning feed.

## See it move

[Opening browser frame](docs/lapis-opening.webp) · [700 km depth frame](docs/lapis-depth.webp) · [Three phone states](docs/lapis-phone-study.webp) · [Short renderer clip](docs/a-pull-through-fiji.mp4)

We compared three actual phone compositions against the earlier editions. The shipped bookplate preserves the whole globe and gives the slider the first screen on a typical phone. The clip uses the shipped scene renderer and catalog, not an illustrative concept render.

## Run locally

With Node.js 22+ and Python 3:

```sh
npm test
npm run smoke
npm start
```

Open `http://localhost:8080`. The exhibit serves modules over HTTP; opening a local HTML file directly won't work.

## Sources and creative brief

- [Astra's design brief](docs/creative-brief.md)
- [USGS Earthquake Catalog FDSN API](https://earthquake.usgs.gov/fdsnws/event/1/) and [USGS on determining earthquake depth](https://www.usgs.gov/programs/earthquake-hazards/determining-depth-earthquake)
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) public-domain land geometry and [Gray Earth shaded relief](docs/relief.md)
- [Catalog methods, reproduction, and local verification](docs/METHODOLOGY.md)

The catalog is a frozen historical extract of 23,562 preferred-magnitude M5.5+ earthquakes in 1976–2025 UTC. The globe is an illustration; its material, cutaway and lighting are not a geological model. Origin depths are reported catalog estimates, not measured slab geometry or a forecast. The depth ruler in the opened slice is a local coordinate scale, not the scale of the globe.
