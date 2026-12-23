# custom-name-display Specification

## Purpose

Defines adaptive label column sizing, measure-based tier-label typography, inspector tier-picker readability, tab-bar list-name sizing, and Full Board JPG tier-label rendering for custom tier and list names.

## Requirements

### Requirement: Board tier label column adapts to custom tier names
The tier board SHALL compute a single uniform label column width across all rows in a list, keeping the compact `120px` width when every tier label is two characters or fewer with no subtitles, and widening up to `204px` when any tier uses a longer custom name or subtitle.

#### Scenario: Default short tier codes without subtitles remain compact
- **WHEN** all tiers in the active list have labels of two characters or fewer and no subtitles
- **THEN** the tier label column renders at `120px` width with no horizontal shrinkage of the poster strip

#### Scenario: Custom word tier labels or subtitles widen the shared column
- **WHEN** one or more tiers in the active list use custom labels longer than two characters or tier subtitles (such as `Masterpiece`, `Guilty Pleasure`, or `Forgettable`)
- **THEN** all tier rows on the board share a wider label column sized up to `204px` so the vertical divider stays aligned down the board

### Requirement: Board tier labels size smoothly to fit without mid-word breaks
Tier labels and subtitles on the live board SHALL be sized using measured text width and word-boundary wrapping across up to two lines, rendering short codes (`<= 2` chars) at `34px`, custom labels at `18px` or larger (`23px`–`28px` target), and tier subtitles at `12.5px`–`14.5px`.

#### Scenario: Short tier codes with subtitles render clearly larger
- **WHEN** a tier displays a short code (`D`, `F`) alongside a subtitle (`Forgettable`, `Not for me`)
- **THEN** the main code renders at `34px` and the subtitle renders at `14.5px` (or `>= 12.5px` when wrapped) inside the widened label column

#### Scenario: Multi-word custom tier labels wrap cleanly across two lines
- **WHEN** a tier uses a multi-word custom label (such as `Must Watch` or `Guilty Pleasure`)
- **THEN** the label wraps at word boundaries onto at most two lines at a readable display font size (`>= 18px`) without splitting words mid-letter

#### Scenario: Long single-word custom tier labels stay readable above body size
- **WHEN** a tier uses a single long word up to 16 characters (such as `Masterpiece`)
- **THEN** the label renders at a minimum of `18px` inside the widened column rather than dropping to `14px`

### Requirement: Inspector tier picker keeps custom tier labels unclipped
The item inspector's tier-picker grid SHALL adapt its column count and wrapping so custom tier labels remain legible without single-line ellipsis truncation.

#### Scenario: Long custom tier labels use a two-column wrapping picker
- **WHEN** the active list contains any tier label longer than six characters
- **THEN** the inspector tier-picker displays buttons in a two-column grid with readable text that wraps across up to two lines instead of truncating with an ellipsis

### Requirement: Tab bar displays custom tier list names with larger typography
Tab items in the workspace tab bar SHALL render list names at `14px` and allow up to `340px` tab width without adding an extra title header above the tier board.

#### Scenario: Custom list names are readable in tabs without compressing the board
- **WHEN** a user renames a tier list tab to a custom title
- **THEN** the tab bar displays the title at `14px` up to `340px` width while preserving the full vertical height of the tier board

### Requirement: Full Board JPG export adapts tier label column and typography
Full Board JPG exports SHALL dynamically widen the label column (`160px` baseline up to `256px`) when custom tier names or subtitles are present, fitting tier labels down to a `26px` floor (`54px` for short codes) and tier subtitles at `14px`–`18px`.

#### Scenario: Exporting a board with custom tier names or subtitles preserves legibility
- **WHEN** a user exports a Full Board JPG for a list with custom tier labels or subtitles
- **THEN** the exported image widens the label column to accommodate the longest label/subtitle, renders tier labels at `26px` or larger (`54px` for `<= 2`-char codes), and renders subtitles at `14px`–`18px`
