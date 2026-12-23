# item-image-gallery Specification

## Purpose

Defines the per-title image gallery positioned beside the inspector poster, combining on-demand TMDB backdrops/stills and alternate posters with persistent local custom images, bounded in-memory caching, a full-screen lightbox viewer, and setting any gallery image as the board poster.

## Requirements

### Requirement: Inspector displays a per-title gallery beside the poster without filter pills
The item inspector SHALL display a per-title image gallery positioned beside the primary poster preview, without category filter pills, showing a compact thumbnail grid, an overflow indicator when more images exist, and an action to add local custom images.

#### Scenario: Viewing a title with gallery images in the inspector
- **WHEN** a user selects a title that has gallery images
- **THEN** the inspector displays the primary poster at its fixed detail size alongside a compact gallery grid of thumbnails without filter pills and an add-image control

#### Scenario: Narrow inspector width remains usable
- **WHEN** the inspector panel is resized down to its minimum width
- **THEN** the gallery beside the poster adapts within the available width without clipping or causing horizontal overflow in the inspector

#### Scenario: Gallery overflows the inline thumbnail cap
- **WHEN** a title has more gallery images than the inline preview slot limit
- **THEN** the inline grid displays an overflow tile indicating the remaining image count and clicking it opens the lightbox

#### Scenario: Viewing a title with no TMDB key configured
- **WHEN** a user selects a title while no TMDB API key is configured
- **THEN** any local custom images and the primary poster remain viewable in the gallery and lightbox, and the gallery indicates that TMDB images require a key in Settings without failing

### Requirement: TMDB backdrops and alternate posters load on demand
The system SHALL NOT fetch gallery image lists or image files during CSV import; instead, it SHALL resolve the title's TMDB gallery (backdrops or episode stills, plus alternate posters) and fetch image bytes on demand when a title is inspected or viewed in the lightbox.

#### Scenario: First-time inspection of an imported title
- **WHEN** a user selects an imported title with a TMDB key configured
- **THEN** the system resolves its TMDB identity if missing, retrieves the list of available backdrops/stills and alternate posters, and fetches only the thumbnails needed for the inline gallery preview

#### Scenario: Switching away before or during load
- **WHEN** a user rapidly selects another title while a previous title's gallery request is in flight
- **THEN** the inspector displays only the currently selected title's gallery without showing stale images from the prior title

### Requirement: Users can add and remove local custom gallery images
The system SHALL allow users to attach local image files to a title's gallery, persist them locally across restarts, and delete custom images they added.

#### Scenario: Adding a local image to a title's gallery
- **WHEN** a user clicks the add-image control in the inspector gallery and selects a valid image file (`.jpg`, `.jpeg`, `.png`, or `.webp`)
- **THEN** the image is saved locally for that title's `imdbId`, appears immediately in the gallery, and remains available after restarting the application

#### Scenario: Deleting a local custom image
- **WHEN** a user triggers delete on a local custom image in the lightbox
- **THEN** the image file is removed from local storage, removed from the title's gallery, and the lightbox advances to an adjacent image or closes if none remain

#### Scenario: TMDB-sourced images cannot be deleted
- **WHEN** a user views a TMDB backdrop, still, or alternate poster in the lightbox
- **THEN** no delete action is shown for that image

### Requirement: Full-screen lightbox supports navigation and high-resolution viewing
Clicking any gallery thumbnail, the overflow tile, or the primary inspector poster SHALL open a full-screen lightbox displaying the active image, title context, item counter, thumbnail strip, and keyboard/pointer navigation.

#### Scenario: Opening the lightbox from the inspector
- **WHEN** a user clicks a thumbnail, the overflow tile, or the primary poster in the inspector
- **THEN** a full-screen lightbox opens focused on the corresponding image and fetches its high-resolution image on demand if not already cached

#### Scenario: Navigating images with keyboard or buttons
- **WHEN** the lightbox is open with multiple images and the user presses `ArrowRight` / `ArrowLeft` or clicks the next/previous controls
- **THEN** the lightbox transitions to the next or previous image and updates the counter and active thumbnail indicator

#### Scenario: Closing the lightbox
- **WHEN** the user presses `Escape`, clicks the close button, or clicks the dark backdrop outside the image
- **THEN** the lightbox closes and returns focus cleanly to the workspace without triggering unintended global modal actions

### Requirement: Users can set any gallery image as the title's board poster
The lightbox SHALL provide an action to set any displayed gallery image—whether a TMDB alternate poster, TMDB backdrop/still, or local custom image—as the title's active board poster.

#### Scenario: Promoting a gallery image to the board poster
- **WHEN** a user views any gallery image in the lightbox and clicks "Set as board poster"
- **THEN** the system persists that image to the title's poster store, sets `posterState` to `ok`, and immediately updates the poster in the inspector, tier board, and unranked pool

### Requirement: Gallery image caches stay bounded in memory
TMDB gallery metadata and loaded thumbnail/full-resolution image blobs SHALL be kept in memory only with bounded capacity limits that evict least-recently-used entries and revoke their object URLs.

#### Scenario: Evicting least-recently-used images under heavy browsing
- **WHEN** a user inspects many titles or browses more gallery images than the configured in-memory cache limits
- **THEN** least-recently-used thumbnail and full-resolution entries are evicted from memory and their object URLs are revoked to cap RAM consumption

### Requirement: SteamGridDB alternate grids and heroes load on demand for games
For `Video Games` items, the system SHALL NOT fetch gallery image lists or image files during CSV import; instead, it SHALL resolve the item's SteamGridDB gallery (alternate portrait grids and static wide heroes, filtered with `nsfw=false` and `humor=false`) on demand when the game is inspected or viewed in the lightbox, and SHALL persist any newly resolved `sgdbId` on the item.

#### Scenario: First-time inspection of a Video Games item
- **WHEN** a user selects a `Video Games` item with a SteamGridDB key configured
- **THEN** the system resolves its `sgdbId` if missing, retrieves available static portrait grids and wide heroes from SteamGridDB, and fetches only the thumbnails needed for the inline gallery preview

#### Scenario: Switching away before or during a game gallery load
- **WHEN** a user rapidly selects another item while a previous game's SteamGridDB gallery request is in flight
- **THEN** the inspector displays only the currently selected item's gallery without showing stale images from the prior game

#### Scenario: Viewing a Video Game with no SteamGridDB key configured
- **WHEN** a user selects a `Video Games` item while no SteamGridDB API key is configured
- **THEN** any local custom images and the primary poster remain viewable in the gallery and lightbox, and the gallery indicates that SteamGridDB images require a key in Settings without failing

#### Scenario: SteamGridDB-sourced images cannot be deleted
- **WHEN** a user views a SteamGridDB grid or hero in the lightbox
- **THEN** no delete action is shown for that image

#### Scenario: Promoting a SteamGridDB gallery image to the board poster
- **WHEN** a user views a SteamGridDB grid or hero in the lightbox and clicks "Set as board poster"
- **THEN** the system persists that image to the item's poster store, sets `posterState` to `ok`, and immediately updates the poster in the inspector, tier board, and unranked pool
