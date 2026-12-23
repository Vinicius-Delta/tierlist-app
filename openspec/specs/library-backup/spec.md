# library-backup Specification

## Purpose

Allows users to save and restore all currently open tier-list tabs as validated same-machine JSON backup files from the application `File` menu, protecting existing open tabs with confirmation and non-destructive error handling.

## Requirements

### Requirement: Save open tabs backup from File menu
The application SHALL provide a `Save Backup…` command in the `File` menu (accelerator `CmdOrCtrl+S`) that writes a JSON snapshot of all currently open tier-list tabs (`version`, `lists`, `order`, and `activeId`) to a user-chosen file path.

#### Scenario: Saving open tabs writes a valid JSON backup
- **WHEN** one or more tier-list tabs are open and the user triggers `Save Backup…` and chooses a destination path
- **THEN** the system writes a formatted JSON file containing `version: 1`, all open lists (including their items, tiers, pool, palette selection, and trash entries), tab order, and the active tab ID, using a default suggested filename of `tierlist-backup-YYYY-MM-DD.json`

#### Scenario: Canceling the save dialog makes no changes
- **WHEN** the user triggers `Save Backup…` and cancels the OS save dialog
- **THEN** no file is written and no error feedback is shown

#### Scenario: Saving excludes secrets, cached images, and layout preferences
- **WHEN** a backup file is saved
- **THEN** the file MUST NOT include the TMDB API key (`settings.json`), embedded poster or gallery image bytes, or window layout preferences

#### Scenario: Saving with no open tabs does not write an empty backup
- **WHEN** zero tier-list tabs are open and the user triggers `Save Backup…`
- **THEN** no save dialog writes an empty backup and the user receives brief feedback explaining there are no open tabs to save

### Requirement: Load backup file from File menu with replace confirmation
The application SHALL provide a `Load Backup…` command in the `File` menu (accelerator `CmdOrCtrl+Shift+O`) that reads an external JSON backup file and replaces all currently open tabs with its contents, requesting confirmation when tabs are currently open.

#### Scenario: Loading into an empty workspace restores immediately
- **WHEN** zero tier-list tabs are open and the user selects a valid backup JSON file via `Load Backup…`
- **THEN** the system restores all lists, tab order, active tab, tiers, pools, trash entries, and cached poster references immediately without showing a confirmation prompt, and autosaves the restored library locally

#### Scenario: Loading while tabs are open prompts for confirmation
- **WHEN** one or more tier-list tabs are open and the user selects a valid backup JSON file via `Load Backup…`
- **THEN** the system shows a confirmation prompt summarizing how many open tabs will be replaced by how many tabs from the selected backup file before modifying state

#### Scenario: Confirming replacement restores backup and persists it
- **WHEN** the user confirms replacing open tabs in the confirmation prompt
- **THEN** all open tabs are replaced with the backup's lists, tab order, and active tab, and the restored library is persisted to local storage via autosave

#### Scenario: Canceling confirmation preserves current workspace
- **WHEN** the user cancels the replacement confirmation prompt
- **THEN** all currently open tabs, rankings, order, and active tab remain unchanged

#### Scenario: Canceling the open dialog makes no changes
- **WHEN** the user triggers `Load Backup…` and cancels the OS open dialog
- **THEN** the current workspace remains unchanged and no error feedback is shown

### Requirement: Strict validation and non-destructive error handling on load
The application SHALL reject malformed, oversized, or unreadable backup files before replacing workspace state and report the failure clearly to the user.

#### Scenario: Rejecting oversized backup files
- **WHEN** the user selects a backup file exceeding 25 MB
- **THEN** the system rejects the file with a clear size-limit error and leaves all open tabs unchanged

#### Scenario: Rejecting invalid JSON or unsupported schema
- **WHEN** the user selects a file containing invalid JSON, an unsupported `version`, or malformed list, item, tier, pool, or trash structures
- **THEN** the system rejects the file with a clear validation error and leaves all open tabs unchanged

#### Scenario: Handling write errors during save
- **WHEN** writing the backup file fails (for example due to permission errors or a full disk)
- **THEN** the system reports the error to the user and leaves existing open tabs and internal autosave state intact
