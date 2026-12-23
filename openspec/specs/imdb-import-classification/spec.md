# imdb-import-classification Specification

## Purpose

Defines how IMDb CSV imports normalize title types across export formats, classify titles into media buckets including Video Games, and let users resolve unrecognized outlier types interactively before importing.

## Requirements

### Requirement: Title type normalization across IMDb CSV formats
The system SHALL normalize IMDb `Title Type` values case-insensitively and ignore whitespace and non-alphanumeric separators (such as spaces and hyphens) when classifying imported CSV rows, while preserving the original `Title Type` text on each imported item for display.

#### Scenario: Display-formatted TV and TV Movie types are accepted
- **WHEN** an IMDb CSV contains rows with `Title Type` values `"TV Series"`, `"TV Mini Series"`, `"TV Mini-Series"`, `"TV Episode"`, `"TV Special"`, `"TV Movie"`, or `"TV Short"`
- **THEN** `"TV Series"`, `"TV Mini Series"`, `"TV Mini-Series"`, `"TV Episode"`, and `"TV Special"` classify as TV Shows, `"TV Movie"` and `"TV Short"` classify as Movies (unless routed to Animations), and each item retains its original `Title Type` display text

#### Scenario: CamelCase legacy title types remain supported
- **WHEN** an IMDb CSV contains rows with `Title Type` values `tvSeries`, `tvMiniSeries`, `tvEpisode`, `tvSpecial`, `movie`, `tvMovie`, `short`, `tvShort`, `video`, or `videoGame`
- **THEN** each row classifies identically to its spaced display-formatted counterpart

### Requirement: Video Games bucket classification
The system SHALL support a `Video Games` media bucket alongside `Movies`, `Animations`, and `TV Shows`, and SHALL route `"Video Game"` (`videoGame`) titles to `Video Games` regardless of `"Animation"` genre tags.

#### Scenario: Video Game routes to Video Games bucket
- **WHEN** an imported CSV contains a row with `Title Type` `"Video Game"` or `"videoGame"`
- **THEN** the row is classified into the `Video Games` bucket and produces a `Video Games` tier list tab when non-empty

#### Scenario: Animated Video Game stays in Video Games
- **WHEN** an imported CSV contains a row with `Title Type` `"Video Game"` and `Genres` containing `"Animation"`
- **THEN** the row is classified into `Video Games` rather than `Animations`

### Requirement: Supported-type precedence before Animation routing
The system SHALL route `"Animation"` genre titles into `Animations` only when the row's `Title Type` is a recognized movie or TV type, so unrecognized or unsupported `Title Type` values are never silently absorbed into `Animations`.

#### Scenario: Animated film or TV series routes to Animations
- **WHEN** a row has `Title Type` `"Movie"`, `"TV Series"`, `"TV Mini Series"`, or `"Short"` and `Genres` containing `"Animation"`
- **THEN** the row is classified into `Animations`

#### Scenario: Animated outlier type is flagged as an outlier
- **WHEN** a row has `Title Type` `"Podcast Series"` or `"Music Video"` and `Genres` containing `"Animation"`
- **THEN** the row is treated as an unrecognized outlier rather than automatically placed into `Animations`

### Requirement: Interactive outlier resolution during import preview
When an imported CSV contains one or more rows whose `Title Type` is unrecognized or unsupported (such as `"Podcast Series"`, `"Music Video"`, or blank), the import preview SHALL present those outliers interactively before confirmation, defaulting each outlier to `Skip`, and allowing the user to assign each outlier to `Movies`, `Animations`, `TV Shows`, `Video Games`, or `Skip` individually or in bulk by `Title Type`.

#### Scenario: Outliers default to Skip without blocking import
- **WHEN** a user previews an IMDb CSV containing recognized titles and two `"Podcast Series"` outliers
- **THEN** the preview shows the outlier resolution section with both `"Podcast Series"` items defaulting to `Skip`, and the user can immediately confirm importing the recognized titles without assigning the outliers

#### Scenario: User assigns outliers individually or in bulk before import
- **WHEN** a user assigns an outlier row (or uses bulk assignment for all rows of its `Title Type`) to `TV Shows` in the import preview
- **THEN** the preview bucket counts and total importable count update immediately to include the assigned row(s), and confirming import adds them to the resulting `TV Shows` tier list
