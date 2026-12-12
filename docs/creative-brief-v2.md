# Faultlight / The Fold

This is the Astra 6.3 brief used by the independent build workstreams. It is a creative and technical specification, not a description of the earlier atlas.

## The idea

Rebuild from a blank page around one startling observation: **Half the deep quakes. One window.** In the 1976–2025 USGS catalog extract of M≥5.5 earthquakes, 759 of the 1,425 events at least 300 km deep lie in a rectangle bounded by 27°S–12°S and 174°E–170°W. Show the precise number and the date-line-crossing window. It is not a claim about all earthquakes.

Open on a wide Pacific-centered, date-line-continuous map with Japan, the Americas and actual epicenters. Distinguish the statistical rectangle from the separately outlined 400 km-wide Tonga transect. The signature action, **Fold into depth**, moves the same earthquakes from their epicenters to distance and depth coordinates, revealing an inclined band. Keep a map locator, selection trace and source-event identity through the fold. Offer Japan and Andes as comparisons. A selected event outside a cut does not get an invented section position.

## Art direction

One continuous night chart: midnight ink `#0B0C16`, basalt `#21243A` land, engraved coastlines, frost type and a quiet 15° coordinate grid. Data inks: icy blue `#81AFFE` for shallow, violet `#B592FF` for intermediate, apricot `#FF9157` for deep. Pale lemon `#FFE69B` is reserved for active selection. A tight editorial serif headline, precise mono measurements, flat ruled instrument controls and a distinctive cut-through seam mark. No panels masquerading as decoration, no glowing fog, no fake seismograms, no default green, no globe or welcome overlay.

Keep the map visible at phone and desktop widths without asking the viewer to interact first. A fold should make the evidence easier to compare, not merely decorate the transition. A user who prefers reduced motion sees the final geometry immediately. Magnitude is encoded by area; where horizontal and vertical scales differ, say so. Keep signed reported depths in event details rather than implying the source is more precise than it is.

## Workstream contract

- **Data:** validate the retained local source, normalize events, compute the short-arc distance and the signed cross-track offset, assemble sections and aggregate the snapshot. Polygon and transect tests must cover the date line.
- **Scene:** render the Pacific surface view, depth axes, selection and fold transform locally. Reuse event IDs and only plot events inside the corridor in the section.
- **Editorial shell:** make the story and its controls accessible in one continuous composition. Implement Fold / Unfold, a scrubbable fold position, annual record filtering, comparative cuts, event details, and transparent sources.
- **Integration:** keep state consistent across module boundaries, cache filter/section results separately from animation frames, verify whole workflows and handle empty or unavailable data.

Ship only after desktop and phone-width tests, real-catalog checks, reduced-motion and keyboard checks, and review of the actual result. Keep the existing Site and repository URLs and access settings.
