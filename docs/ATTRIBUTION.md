# Attribution

**Docs:** [README](../README.md) · [AGENTS](../AGENTS.md) · [DATA](../DATA.md) · [Places](./PLACES.md)

Third-party data Pitchkit stores and shows, and what its licence asks of us.

## GeoNames

- **What:** countries (`countryInfo.txt`), first-level divisions (`admin1CodesASCII.txt`) and cities with 15,000+ people (`cities15000.txt`) from the GeoNames gazetteer, <https://www.geonames.org/>, downloaded from <https://download.geonames.org/export/dump/>.
- **Where:** `place_countries`, `place_admin1`, `place_cities`, `place_city_names` (db/021), loaded by `scripts/places-import.mts`; served by `GET /api/places/*`; a creator's picked place shows on their kit.
- **Licence:** Creative Commons Attribution 4.0 (CC BY 4.0), <https://creativecommons.org/licenses/by/4.0/>. Free to use commercially; we must credit GeoNames, link the licence, and say we changed the data.
- **Changes we make:** we keep populated places only (no historical, abandoned or destroyed places), keep only Latin-script alternate names, and add a normalized search spelling (accents removed, lower case).
- **Credit line** (use it wherever the data is credited to people):

  > Place names from [GeoNames](https://www.geonames.org/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Filtered and normalized by Pitchkit.

- **Shown to people:** `/privacy` (the app's only legal page), last line: "Place data from GeoNames, CC BY 4.0." with GeoNames linked (placement by Product Designer, 2026-12-18; Randy to confirm). Not in the Edit profile dialog, not on the public kit.
