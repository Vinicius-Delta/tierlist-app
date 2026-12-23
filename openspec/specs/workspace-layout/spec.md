# workspace-layout Specification

## Purpose

Defines workspace panel sizing between the tier board and item inspector, unified poster tile scaling across the board and unranked pool, and persistence of those layout preferences.

## Requirements

### Requirement: Resizable horizontal split between board and inspector
Users SHALL be able to resize the horizontal split between the tier board column and the right-side item inspector via a draggable divider, without collapsing either panel.

#### Scenario: Dragging the divider widens or narrows the inspector
- **WHEN** a user drags the vertical divider left or right between the board column and the item inspector
- **THEN** the inspector width updates smoothly within non-collapsible minimum and maximum bounds while the board column fills the remaining workspace width

#### Scenario: Double-clicking the divider resets the inspector width
- **WHEN** a user double-clicks the vertical divider
- **THEN** the inspector width resets to its default width

#### Scenario: Inspector width persists across reloads
- **WHEN** a user resizes the inspector and reloads or reopens the application
- **THEN** the workspace restores the saved inspector width clamped to the current viewport bounds

### Requirement: Unified board and pool poster scaling independent of detailed view
Users SHALL be able to scale poster tiles across tier rows and the unranked pool together without changing the detailed poster preview in the item inspector or JPG exports.

#### Scenario: Adjusting poster scale updates tier rows and pool tiles together
- **WHEN** a user adjusts the board poster scale control
- **THEN** poster tiles in all tier rows, the unranked pool, and the active drag preview resize uniformly while preserving their 2:3 poster aspect ratio

#### Scenario: Detailed inspector preview and exports remain unaffected
- **WHEN** the user scales board and pool poster tiles up or down
- **THEN** the detailed poster preview in the item inspector retains its fixed detail size and exported JPG layouts are unchanged

#### Scenario: Poster scale persists across reloads
- **WHEN** a user changes the poster scale and reloads or reopens the application
- **THEN** the board and unranked pool restore the saved poster scale

### Requirement: Unranked pool keeps horizontal scrolling and accommodates scaled posters
The unranked pool SHALL remain a single-row horizontally scrolling strip whose container height adapts automatically to the active poster scale, and vertical mouse-wheel input anywhere over the unranked pool panel SHALL scroll the strip horizontally when it overflows.

#### Scenario: Scaling posters larger does not clip pool cards
- **WHEN** a user increases the poster scale with overflowing titles in the unranked pool
- **THEN** the unranked pool remains horizontally scrollable in a single row and expands vertically enough to display the scaled poster cards and horizontal scrollbar without vertical clipping

#### Scenario: Vertical mouse wheel over the pool panel scrolls horizontally
- **WHEN** the unranked pool strip overflows horizontally and a user scrolls a vertical mouse wheel anywhere over the pool panel (header or strip) without holding `Ctrl`
- **THEN** the unranked pool strip scrolls horizontally by the normalized wheel delta

#### Scenario: Trackpad horizontal wheel and Ctrl+wheel zoom remain preserved
- **WHEN** a user performs a horizontal wheel gesture (`deltaX`) or holds `Ctrl` while scrolling over the pool panel
- **THEN** horizontal wheel gestures scroll horizontally using native `deltaX` and `Ctrl+wheel` is not hijacked for horizontal scrolling

#### Scenario: Pool without horizontal overflow ignores vertical mouse wheel
- **WHEN** the unranked pool strip fits within its container without horizontal overflow and a user scrolls vertically over the pool panel
- **THEN** the pool strip scroll position remains unchanged and the wheel event is not unnecessarily intercepted
