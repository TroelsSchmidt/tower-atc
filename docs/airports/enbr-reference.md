# ENBR (Bergen Flesland) real-world ground layout reference

Cited source facts for ENBR's real-world ground layout, backing the
`src/airports/enbr.ts` Movement Area Graph (ADR-0001) and background map
features (ADR-0004). This is the place to verify or update a real-world
fact instead of re-researching it from scratch.

Two source types are cited throughout:

- **AIP**: Avinor's eAIP Norway, aerodrome chapter for ENBR
  (`https://aim-prod.avinor.no/no/AIP/` → AD 2 ENBR), cited as
  `AD 2 ENBR <paragraph>`. Quoted figures below are from the 26 NOV 2026
  AIRAC cycle; Avinor amends the AIP periodically, so a figure here may
  drift from the current cycle — re-check the cited paragraph if a fact
  looks stale.
- **OSM**: OpenStreetMap `aeroway=*` data for ENBR, pulled via the
  Overpass API (query below) and cited by feature `ref`/count rather than
  a specific node/way id, since OSM ids can change on edits but `ref`
  values are stable identifiers assigned by the data itself.

## Runway 17/35

Source: `AD 2 ENBR 2.12` (physical characteristics), `AD 2 ENBR 2.13`
(declared distances), `AD 2 ENBR 2.2` item 8 (reference code).

| Fact | Value |
| --- | --- |
| Orientation | 170.53° / 350.54° true |
| Dimensions | 2990 m × 45 m, asphalt, grooved, PCN-70/F/A/X/U |
| Aerodrome reference code | RWY 17: code 4E, precision CAT II; RWY 35: code 4E, precision CAT I |
| TORA / ASDA / TODA / LDA, RWY 17 | 2826 / 2826 / 3119 / 2557 m |
| TORA / ASDA / TODA / LDA, RWY 35 | 2795 / 2795 / 3095 / 2525 m |
| THR RWY 17 coordinates | 601815.24N 0051252.17E |
| THR RWY 35 coordinates | 601657.16N 0051318.39E |

OSM corroborates the real threshold positions (way tagged
`aeroway=runway`, `ref=17/35`) at approximately 60.3066N 5.2137E (35 end)
and 60.2802N 5.2226E (17 end) — close to, but not pixel-identical to, the
AIP's surveyed coordinates above; `enbr.ts` projects from the AIP
coordinates, treating OSM as topology/connectivity confirmation rather
than the position source of record for the runway itself.

## Taxiway inventory

Source: `AD 2 ENBR 2.8` item 2 (width/surface/PCN/reference code),
`AD 2 ENBR 2.9` item 2 (marking, confirms which taxiways exist), OSM
`aeroway=taxiway`/`taxilane` ways (confirms real-world connectivity and
centroid positions; 79 `taxiway` + 30 `taxilane` features for ENBR).

| TWY | Width | Reference code | Role |
| --- | --- | --- | --- |
| A1, A2 | 23 m | E | Parallel taxiway ("Y") station, connector |
| A3 | 23 m | E | Parallel taxiway station; OSM's only connector sharing a node with the RWY 35 end — modeled as holding point `HP_A3` |
| A4, A6 | 23 m | E | Parallel taxiway station, connector |
| A5 | 23 m | D | Parallel taxiway station, connector |
| A7 | 23 m | E | Parallel taxiway station; OSM's only connector sharing a node with the RWY 17 end — modeled as holding point `HP_A7` |
| A8 | 23 m | E | Parallel taxiway station, connector |
| A9 | 23 m | E | Parallel taxiway station, connector |
| Y | 23 m | E | The parallel taxiway itself, linking A1-A9 end to end |
| B | 16 m (W of U) / 23 m (E of U) | C (W of U; E of U to stand 83) | Apron link, Terminal Apron area |
| C | 23 m | D | Apron link |
| D | 23 m | D | Apron link, Apron N |
| E, G | 23 m | E | Apron link |
| F | 23 m | D | Apron link |
| H | 23 m | E | Apron link, Remote Apron S |
| J | 23 m | C | Apron link (air taxiing with helicopters prohibited) |
| M | 23 m | D | Apron link |
| N | 23 m | C | Apron link, Remote Apron S |
| R | 23 m | C | Apron link, Terminal Apron |
| U | 23 m | C | Apron link (air taxiing with helicopters prohibited) |
| W | 23 m | D | Apron link |

Wingspan limitations (`AD 2 ENBR 2.8` item 5, "RMK"): TWY C and F max
41.5 m; TWY D max 41.5 m; TWY M max 41.5 m; TWY W max 41.5 m (code E via
TWY G to/from stand 24, and via TWY E to/from stand 27); TWY B east of U
limited to code B aircraft, except max 61 m wingspan from TWY B to stand
83; TWY U max 61 m wingspan from TWY B to stand 83.

`enbr.ts` models the "Y" chain as 9 waypoint nodes A1-A9 (real centroid
positions from OSM) and each lettered taxiway as a single apron-access
node at its real centroid, rather than every individual real pavement
segment — see "Known gaps and modeling simplifications" below.

## Aprons and stands

Source: `AD 2 ENBR 2.8` item 1 (apron surface/strength per named apron),
`AD 2 ENBR 2.20` §3.3 (confirms commercial traffic is normally assigned
Apron N, Terminal Apron, or Remote Apron S — the three aprons `enbr.ts`
makes routable), `AD 2 ENBR 2-3` (the AIP's aerodrome ground chart,
referenced repeatedly as the source of apron names/stand groupings; it is
a graphic, not AIP body text, so stand-to-apron ranges below are
corroborated against OSM `parking_position` numbering rather than quoted
verbatim). OSM `parking_position` features: 105 raw, 50 unique stand refs
after dedup.

| Apron | Surface (AD 2.8) | Stands | Routable? |
| --- | --- | --- | --- |
| Terminal Apron | Concrete, PCN-65/R/A/X/U | 15-20, 23-32 (30 missing) | Yes |
| Apron N | Asphalt, PCN-65/F/A/X/U | 41-48 (44, 45 missing) | Yes |
| Remote Apron S | Asphalt, PCN-65/F/A/W/U | 1-11 | Yes |
| Heli Apron | Asphalt, PCN-65/F/A/X/U | 50-57 (53, 57 missing) | No (background only) |
| Heli Bravo | Asphalt, PCN-66/F/A/W/T | — | No (background only) |
| De-ice Pad Central | Asphalt, PCN-63/F/A/W/T | — (de-icing platform, not a parked stand) | No (background only) |
| — (business jet) | — | 81-84 (83 missing) | No (background only) |

The three routable aprons match `AD 2 ENBR 2.20` §3.3's statement that
commercial ("ervervsmessig") traffic is normally assigned to Apron N,
Terminal Apron, or Remote Apron S — the engine's traffic generation never
produces a Flight destined for the non-routable aprons (ADR-0005; see
also issue #14's explicit scope decision to avoid new traffic types for
helicopter/business-jet/de-ice operations).

## Gate labels

Source: OSM `aeroway=gate` node features (31 total for ENBR).

Real Gate labels found in OSM: B13-B20, C33-C35, D28-D32, E23-E32, F23-F27.
`enbr.ts` attaches each Gate to its real nearest routable stand as an
optional `gateLabel` (ADR-0005 "Gate as optional Stand attachment") —
the exact label-to-stand pairing currently modeled is:

| Stand | Gate |
| --- | --- |
| 17 | B16 |
| 19 | B18 |
| 20 | B20 |
| 23 | E23 |
| 24 | E24 |
| 25 | E25 |
| 26 | F26 |
| 27 | E27 |
| 29 | D29 |
| 31 | E31 |
| 32 | D32 |

Every other routable stand (Remote Apron S 1-11, Terminal 15, 16, 18, 28,
Apron N 41-43/46-48) has no OSM gate feature near it and is bus/stairs
boarding only — addressable only as `STAND <n>`, never `GATE <n>`
(ADR-0005). The remaining real labels in the B13-B20/C33-C35/D28-D32/
E23-E32/F23-F27 range (e.g. B13-B15/B17/B19, C33-C35, D28/D30/D31,
E28-E30/E32, F23-F25/F27) are real OSM `gate` features but either sit
nearest to a non-routable area (e.g. the C-pier gates are not near any of
the three routable aprons) or did not resolve to a unique nearest
routable stand during extraction; they are intentionally left unattached
rather than guessed at, consistent with this doc's "Known gaps" section.

## Inferred SIZE (aerodrome reference code) by apron/taxiway

**Inferred, not authoritative per-stand** — derived from the taxiway
wingspan limits in `AD 2 ENBR 2.8` item 5 and the taxiway reference codes
in item 2, as a rough upper bound on the aircraft a stand's access
taxiway can serve. A specific stand's real max aircraft size is not
separately published per-stand in the AIP text (only the handful of named
exceptions above); do not treat this table as a per-stand type
certificate.

| Apron (by access taxiway) | Inferred upper-bound code | Basis |
| --- | --- | --- |
| Terminal Apron (R, M, F, E) | D (code E only via the named TWY G/stand 24 and TWY E/stand 27 exceptions) | TWY M/F/W wingspan capped at 41.5 m (code D); R/E have no stated cap (code C/E) |
| Apron N (D) | D | TWY D wingspan capped at 41.5 m |
| Remote Apron S (H, N, R) | E (H) / C (N, R) | TWY H has no stated wingspan cap (reference code E); TWY N, R are reference code C |

## Known gaps

These are tracked as future research to-dos, not guessed at:

- **Stands 30, 44, 45, 53, 57, 83 are missing from OSM.** Confirmed empty
  (no `parking_position` feature with that `ref`) in the ENBR OSM
  extract; not modeled as graph nodes. If these stands exist physically,
  their real positions/attachments are unresearched.
- **~12 unlabeled OSM parking-position features** exist in the extract
  beyond the 50 deduped, numbered stands — position-only, no `ref` tag,
  not modeled.
- **De-ice pad geometry is not mapped in OSM** for ENBR (only named in the
  AIP as "DEICE PAD CENTRAL"); `enbr.ts` does not model it, and no
  background-map polygon exists for it yet (ticket #15's job once source
  geometry is found, e.g. from the AIP's AD 2-3 chart image).
- **OSM `holding_position` features (76 total) all have an empty/null
  `ref` tag** for ENBR — a real OSM data gap, not an AIP fact. Holding
  points in `enbr.ts` (`HP_A3`, `HP_A7`) are instead derived from runway
  pavement adjacency: OSM's only two "A"-numbered Y-chain connectors that
  share a node with the `ref=17/35` runway way.
- **Heli Apron's real stand numbering (50-57) has messy/duplicate OSM
  tagging** (e.g. some features double-labeled `H50`-style vs. bare
  numbers) that wasn't fully untangled, since Heli Apron is background-only
  and out of scope for the routable graph.

## Known gaps and modeling simplifications in `enbr.ts`

Documented here (rather than only in code comments) since they affect how
confidently a reader can use the graph as a stand-in for the real layout:

- Only taxiway connectors **A3** and **A7** are modeled as holding points;
  A1, A2, A4-A6, A8, A9 are plain intermediate waypoints on the "Y" chain,
  per the OSM runway-adjacency finding above.
- Each lettered apron taxiway (B, C, D, E, F, G, H, J, M, N, R, U, W) is
  modeled as **one** apron-access node at its real centroid, with **one**
  edge to its nearest real Y-chain attachment, rather than every
  individual real pavement segment. This keeps the graph a practical,
  maintainable size while still using real positions, names, and overall
  topology/grouping.
- Each routable stand connects to its nearest apron-access letter node by
  one synthetic edge, rather than its exact real taxilane path.
- **Background apron footprints (ticket #15) are a derived convex-hull
  approximation, not an import of ENBR's raw OSM apron polygons.** A
  least-squares affine fit of real OSM lat/lon against the graph's existing
  stand x/y positions (attempted to place the real apron/building polygons
  under the graph) produced large, systematically-growing residuals
  (14-81px on an ~900px canvas), showing this project's node positions
  were adjusted by hand at some point after an initial projection and no
  longer line up precisely with real OSM geometry. Each apron's
  background footprint is instead computed as a padded convex hull over
  the real positions of the graph nodes (stands + apron-access nodes) it
  already serves — visually representative of each apron's real extent,
  but not literal OSM polygon data. Heli Apron, Heli Bravo, the de-ice
  pad, and business-jet stands have no modeled background footprint yet,
  for the same reason they have no routable stand positions (see above).

## OSM extent and query used

Bounding box `(60.275, 5.19, 60.31, 5.24)` (south, west, north, east),
queried against the Overpass API (`overpass.kumi.systems` mirror, since
the canonical `overpass-api.de` instance is unreachable from this
environment):

```
[out:json][timeout:90];
(
  way["aeroway"](60.275,5.19,60.31,5.24);
  node["aeroway"](60.275,5.19,60.31,5.24);
  way["building"](60.275,5.19,60.31,5.24);
  relation["aeroway"](60.275,5.19,60.31,5.24);
);
out body;
>;
out skel qt;
```

Result: 3707 elements. Feature counts by `aeroway` tag relevant to this
doc: `parking_position` 105 (50 unique after dedup), `gate` 31,
`taxiway` 79, `taxilane` 30, `apron` 14 (unnamed — apron names are an AIP
fact, not an OSM one), `holding_position` 76 (all with empty `ref`),
`jet_bridge` 15, `helipad` 2.
