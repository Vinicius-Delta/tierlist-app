# title-trash-bin Specification

## Purpose

Lets users soft-remove individual titles from a tier list into a per-tab trash bin and later restore or permanently delete them.

## Requirements

### Requirement: Users can move any title in a list to its per-tab trash bin
The system SHALL allow users to move an individual title from any tier or the unranked pool into that list's trash bin via the inspector Remove action, the `Delete` key while a title is selected outside text inputs, or dragging the card onto the pool Trash target.

#### Scenario: Removing a selected title via the inspector button
- **WHEN** a user selects a title in the tier board or unranked pool and clicks the `Remove` button in the inspector
- **THEN** the title is removed from its tier or pool immediately without a confirmation prompt, added to the active list's trash bin, and selection advances cleanly to a remaining title or clears if none remain

#### Scenario: Removing a selected title via the Delete key
- **WHEN** a title is selected in the active list and the user presses `Delete` while focus is not inside a text input, textarea, or editable element
- **THEN** the selected title moves to the active list's trash bin

#### Scenario: Dragging a card onto the Trash target
- **WHEN** a user drags a poster card from a tier row or the unranked pool over the `Trash` button in the pool header and releases it
- **THEN** the card moves to the active list's trash bin on drop without altering the active list while merely hovering past the button during drag

### Requirement: Trashed titles are excluded from active counts, Wrapped stats, and exports
The system SHALL exclude trashed titles from the list's active title count, tier rows, unranked pool, Wrapped story statistics, and JPG exports while preserving the item's metadata and cached artwork while in trash.

#### Scenario: Tab counts and exports exclude trashed titles
- **WHEN** a title is moved to the active list's trash bin
- **THEN** the tab item count decreases by one, the title no longer appears in the board, pool, Wrapped preview, or exported JPGs, and the trashed count badge increments by one

### Requirement: Users can browse and restore trashed titles from the Trash Bin
The system SHALL provide a per-tab `Trash` button showing the current trashed count that opens a Trash Bin dialog where users can restore any trashed title back to its previous tier if that tier still exists, or to the unranked pool otherwise.

#### Scenario: Restoring a title whose previous tier still exists
- **WHEN** a user opens the Trash Bin and clicks `Restore` on a title that was removed from an existing tier
- **THEN** the title leaves the trash bin and is placed back into that tier and the active list

#### Scenario: Restoring a title from the pool or a deleted tier
- **WHEN** a user clicks `Restore` on a title that was removed from the unranked pool or from a tier that was subsequently deleted
- **THEN** the title leaves the trash bin and is placed into the active list's unranked pool

### Requirement: Users can permanently delete trashed titles with confirmation
The system SHALL allow users to permanently delete an individual trashed title or empty the active list's entire trash bin only after explicit confirmation, and SHALL persist trash contents across app reloads.

#### Scenario: Permanently deleting or emptying trash requires confirmation
- **WHEN** a user triggers `Delete permanently` on a trashed title or `Empty trash` inside the Trash Bin
- **THEN** the system prompts for confirmation before discarding the title(s) from the list's trash bin

#### Scenario: Trash contents persist across reloads
- **WHEN** a user moves titles to trash and reloads or reopens the application
- **THEN** the active list restores its saved trash bin entries and trashed count
