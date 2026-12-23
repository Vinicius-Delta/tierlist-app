# game-cover-lookup Specification

## Purpose

Configures a SteamGridDB API key locally and fetches exact vertical game covers (`600x900` first, with portrait fallback) and game search results for `Video Games` lists, leaving descriptions blank so IMDb CSV metadata remains the source of truth.

## Requirements

### Requirement: SteamGridDB API key configuration
The system SHALL let the user enter, test, mask, persist locally, and clear a SteamGridDB API key in Settings independently of the TMDB API key, and SHALL display SteamGridDB attribution in Settings.

#### Scenario: Save and test a SteamGridDB key
- **WHEN** the user enters a SteamGridDB API key in Settings and clicks Test or Save
- **THEN** the system verifies the key against SteamGridDB API v2 using Bearer authentication, stores it locally using OS credential encryption when available (browser fallback in dev mode), and displays only a masked suffix on subsequent loads

#### Scenario: Clear SteamGridDB key without affecting TMDB key
- **WHEN** the user clears the saved SteamGridDB API key while a TMDB key is saved
- **THEN** the SteamGridDB key is removed and the TMDB key remains intact

### Requirement: Route Video Games import lookups to SteamGridDB
When resolving covers after an IMDb CSV import, the system SHALL route `Video Games` items to SteamGridDB and Movies, Animations, and TV Shows items to TMDB, without issuing TMDB lookups for games or SteamGridDB lookups for non-games.

#### Scenario: Mixed CSV import routes each bucket to its provider
- **WHEN** a user imports a CSV containing both Movies and Video Games with both API keys configured
- **THEN** Movies resolve covers and overviews via TMDB and Video Games resolve covers via SteamGridDB

#### Scenario: Importing Video Games without a SteamGridDB key
- **WHEN** a user imports a CSV containing Video Games while no SteamGridDB key is configured
- **THEN** the import completes with text placeholders for the games and shows a SteamGridDB-specific missing-key notice without blocking non-game TMDB lookups

### Requirement: Match imported games by title and release year
When resolving an imported game on SteamGridDB, the system SHALL search by title and prefer an exact/best title match whose `release_date` year matches the item's IMDb CSV `year` when available.

#### Scenario: Disambiguating games with the same or similar title
- **WHEN** SteamGridDB returns multiple matching games with different `release_date` years and the imported row has a `year`
- **THEN** the system selects the match whose release year matches (or is closest to) the imported row's year and stores its `sgdbId` on the item

#### Scenario: Imported game without a release year
- **WHEN** an imported game row has no `year` value
- **THEN** the system selects the best matching SteamGridDB search result without failing

### Requirement: Prefer 600x900 static grids with portrait fallback and blank overview
For each matched game, the system SHALL request static, non-NSFW, non-humor grids prioritizing `600x900` ordered by highest score, fall back to other portrait grids (`height > width`) when no `600x900` grid is available, leave `overview` unset, and set `posterState` to `missing` if no portrait grid exists.

#### Scenario: 600x900 grid available
- **WHEN** a matched game has one or more static, non-NSFW, non-humor `600x900` grids
- **THEN** the system downloads the highest-scored `600x900` grid, caches it as the item's poster, sets `posterState` to `ok`, and leaves `overview` blank

#### Scenario: No 600x900 grid, other portrait grid available
- **WHEN** a matched game has no `600x900` grid but has another static, non-NSFW, non-humor portrait grid (`height > width`)
- **THEN** the system downloads the highest-scored portrait grid as the item's poster, sets `posterState` to `ok`, and leaves `overview` blank

#### Scenario: No portrait grid available
- **WHEN** a matched game has no portrait grid (only landscape or zero grids)
- **THEN** the system leaves `posterState` as `missing` and `overview` blank without falling back to a landscape image

### Requirement: Search SteamGridDB when adding titles to a Video Games tab
When the Add Title dialog is opened from a `Video Games` tab, the system SHALL search SteamGridDB by name, display results with thumbnail, title, and release year, add selected games to the pool using a synthetic `sgdb-<id>` ID with `sgdbId` populated and `overview` blank, and preserve the empty-card fallback and duplicate/trash checks.

#### Scenario: Adding a game from search results
- **WHEN** a user opens Add Title on a `Video Games` tab with a SteamGridDB key configured, searches by name, and picks a result
- **THEN** the item is added to the active list's pool with id `sgdb-<id>`, `sgdbId` set, `titleType` `"videoGame"`, blank `overview`, and the selected portrait grid cached as its poster when available

#### Scenario: Adding a game without a SteamGridDB key
- **WHEN** a user opens Add Title on a `Video Games` tab without a SteamGridDB key configured
- **THEN** no remote search runs, a hint to add a SteamGridDB key in Settings is shown, and the empty-card fallback remains usable

#### Scenario: Duplicate or trashed game result
- **WHEN** a user picks a SteamGridDB result whose `sgdb-<id>` already exists in the list or trash
- **THEN** no duplicate is created, and if it is in the trash the user is offered to restore it

### Requirement: Support JPEG, PNG, and WebP poster images accurately
The system SHALL detect JPEG, PNG, or WebP format from image bytes when creating poster object URLs in memory so non-JPEG SteamGridDB grids render and export reliably.

#### Scenario: Loading a PNG or WebP game cover
- **WHEN** a cached poster file contains valid PNG or WebP bytes
- **THEN** the poster cache serves its object URL with the matching MIME type (`image/png` or `image/webp`) and displays it in the board, pool, inspector, and exports

### Requirement: Only fetch SteamGridDB images from HTTPS allowlisted hosts
The main process SHALL reject any SteamGridDB image fetch whose URL is not `https:` or whose hostname is not an allowlisted SteamGridDB CDN host.

#### Scenario: Disallowed image URL
- **WHEN** a SteamGridDB image fetch is given a non-HTTPS URL or a host outside the SteamGridDB CDN allowlist
- **THEN** the fetch is rejected without making a network request
