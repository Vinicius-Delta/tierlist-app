# tier-board-ranking Specification

## Purpose

Defines workspace layout containment, item inspector visibility, and reliable drag-and-drop placement between the unranked pool and tier rows for imported CSV lists of any size.

## Requirements

### Requirement: Workspace grid contains large unranked pools without hiding the inspector
The board column and unranked pool SHALL remain constrained to the available workspace width regardless of how many items are in the unranked pool, keeping the right-side item inspector visible within the viewport and enabling horizontal scrolling within the pool strip.

#### Scenario: Importing a CSV with dozens of titles
- **WHEN** a user imports a CSV containing 30 or more movies into a tab
- **THEN** the board column does not expand past its workspace column track, the unranked pool strip scrolls horizontally, and the right-side inspector remains visible inside the window

#### Scenario: Selecting a card in a large imported pool
- **WHEN** a user clicks any movie card in the unranked pool
- **THEN** the item inspector remains on screen and updates to display that title's details

#### Scenario: Pool cards remain unclipped with horizontal scrollbar
- **WHEN** the unranked pool strip displays a horizontal scrollbar due to overflowing items
- **THEN** poster cards inside the pool remain vertically accommodated without clipping their interactive area

### Requirement: Cards can be dragged from the pool into any tier and across tiers
Dragging a card from the unranked pool or from any tier SHALL target the tier row or card position directly under the pointer, including empty or sparse tier rows, without getting trapped in intermediate tiers or pulled back to pool items.

#### Scenario: Dragging from the unranked pool into an empty tier row
- **WHEN** a user drags a movie card from the unranked pool onto any empty tier row (such as S, A, B, C, D, or F) and releases it
- **THEN** the card moves out of the pool and is placed into that target tier row

#### Scenario: Dragging upward past populated or intermediate tiers
- **WHEN** a user drags a card from the unranked pool upward across lower tiers into an upper empty tier (such as S or A)
- **THEN** the card follows the pointer into the upper target tier instead of staying trapped in an intermediate tier

#### Scenario: Reordering within the unranked pool or a tier
- **WHEN** a user drags a card horizontally to another card's position within the unranked pool or within a tier row
- **THEN** the card reorders to the hovered position within that container
