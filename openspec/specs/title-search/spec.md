# title-search Specification

## Purpose

Lets users add a single title to the active list by searching TMDB by name, with an empty-card fallback for titles that cannot be found.

## Requirements

### Requirement: Search titles by name
The system SHALL let the user search TMDB by name and display results with poster, title, year and media type.

#### Scenario: Results shown
- **WHEN** the user types a name in the add-title dialog and a TMDB key is configured
- **THEN** matching movies and TV shows are listed with poster, title, year and type

#### Scenario: No TMDB key
- **WHEN** the user opens the add-title dialog without a TMDB key
- **THEN** no search is performed and a hint to add a key in Settings is shown

### Requirement: Add a search result to the pool
The system SHALL add the chosen result to the active list's pool with its overview, poster and TMDB identity.

#### Scenario: Result with IMDb id
- **WHEN** the user picks a result that has an IMDb id in TMDB external ids
- **THEN** the item is added to the pool using that IMDb id

#### Scenario: Result without IMDb id
- **WHEN** the user picks a result that has no IMDb id
- **THEN** the item is added to the pool using the id `tmdb-<type>-<id>`

### Requirement: Empty card fallback
The system SHALL always offer to create an empty card with the typed title, whether or not the search returned results.

#### Scenario: Create empty card
- **WHEN** the user chooses "Add as empty card" with a non-empty typed title
- **THEN** an item with that title, no poster and a `manual-<uuid>` id is added to the pool

#### Scenario: Offered alongside results
- **WHEN** the search returns results
- **THEN** the empty-card option is still shown below them

#### Scenario: Blank title
- **WHEN** the typed title is empty or whitespace
- **THEN** the empty-card option is disabled

### Requirement: Empty card poster
The system SHALL allow an empty card to receive a poster through the existing local image flow.

#### Scenario: Set local image as poster
- **WHEN** the user adds a local image to an empty card and sets it as poster
- **THEN** the card shows that image as its poster

### Requirement: Duplicate handling
The system SHALL NOT add a title whose id already exists in the active list, and SHALL offer to restore it when it is in the trash.

#### Scenario: Already in list
- **WHEN** the user adds a title whose id is already in the list
- **THEN** no item is added and the user is told it already exists

#### Scenario: In trash
- **WHEN** the user adds a title whose id is in the list's trash
- **THEN** the user is offered to restore it instead of creating a new item
