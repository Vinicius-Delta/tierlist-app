# wrapped-export Specification

## Purpose

Defines the visual styling, live tier-color derivation, legibility guarantees, and preview consistency for the 1080×1920 Wrapped story card set so exported story cards match the active tier list's editorial aesthetic and color style.

## Requirements

### Requirement: Wrapped cards follow the Editorial Board surface system
All Wrapped story cards (`c1`–`c5`) SHALL use the application's Editorial Board neutral surface system (`#f6f4ee` warm paper, `#ffffff` framed blocks with `#d5d0c5` / `#e4e0d6` dividers, and `#0e0e0e` obsidian header bands or accent containers) rather than hardcoded neon backgrounds.

#### Scenario: Cover and Full List cards match Full Board header framing
- **WHEN** the Cover (`c1`) or The Full List (`c5`) card is rendered
- **THEN** the card presents an `#0e0e0e` header band displaying the active tier color swatches and `#f6f4ee` warm paper body, with The Full List rendering tier rows inside a `#ffffff` bordered board frame matching the Full Board JPG style

#### Scenario: Preview workspace surfaces match editorial paper tones
- **WHEN** the Wrapped preview grid displays loading placeholders or card frames
- **THEN** placeholder and card frame backgrounds use warm paper/neutral surface tones aligned with the application chrome rather than `#161616` or `#0b0b0b`

### Requirement: Wrapped accents derive from the active list's live tier colors
Wrapped story card accents—including pills, stickers, backdrop accents, genre bars, and tier badges—SHALL be derived from the active tier list's live `tiers` colors in order, falling back to the list's selected `paletteId` preset colors when the board has fewer than four tiers.

#### Scenario: Applying a palette preset updates Wrapped card colors
- **WHEN** a user switches the active tier list's palette preset (e.g., Sunset Dawn-to-Dusk or Verdict Scale) and opens Wrapped preview or Export Wrapped
- **THEN** all Wrapped cards update to use the new tier colors without retaining hardcoded lime, purple, pink, or orange fills

#### Scenario: Custom per-tier recoloring carries into Wrapped cards
- **WHEN** a user manually recolors an individual tier (such as the top tier or the tier containing the Hot Take title)
- **THEN** Card 2 (Your Top Tier) reflects the top tier's custom color, Card 3 (Hot Take) reflects the color of the tier containing the Hot Take item, and Card 4 (Your Taste) uses the top tiers' colors for its genre bars

### Requirement: Tier-colored Wrapped elements preserve legible text contrast
Every Wrapped pill, sticker, badge, stat callout, and tier label drawn on a tier-derived or obsidian/paper fill SHALL select contrasting ink (`#111111` or `#f6f4ee`) based on the fill's luminance.

#### Scenario: Bright and dark tier colors both remain readable
- **WHEN** a tier uses either a high-luminance color (such as `#ffe082` or `#c8ff3d`) or a low-luminance color (such as `#0d0d0d` or `#1b1d3d`)
- **THEN** text placed on that color in Wrapped pills, stickers, or tier cells uses dark ink `#111111` on bright fills and light ink `#f6f4ee` on dark fills

### Requirement: Wrapped Full List card adapts tier label column and font fit
Wrapped Card 5 (The full list) SHALL widen its tier label column from `128px` up to `198px` when the active list uses custom tier labels longer than two characters, and SHALL size tier labels using measured canvas text width down to a `26px` floor with word-boundary wrapping across up to two lines.

#### Scenario: Custom tier names remain readable on Wrapped Card 5
- **WHEN** Wrapped Card 5 is rendered for a list whose tiers have custom word labels (such as `Masterpiece` or `Guilty Pleasure`)
- **THEN** Card 5 widens the tier label column for the board frame and renders tier labels at `26px` or larger without shrinking to `22px` or breaking words mid-letter

### Requirement: Wrapped Cover card features the custom tier list name prominently
Wrapped Cover (`c1`) SHALL display the active tier list's custom name in the `#0e0e0e` header band rather than restricting it solely to the bottom footer.

#### Scenario: Cover card highlights the user's custom list title
- **WHEN** Wrapped Cover (`c1`) is rendered or exported for a tier list
- **THEN** the `#0e0e0e` header band displays the active list's name in high-contrast `#f6f4ee` display typography alongside the Wrapped pill and tier swatches
