# Tierlist

Local-first desktop app for ranking films and shows. Import an IMDb list as CSV, sort titles into tier lists by tab, and export them as JPG.

**[Download for Windows](https://github.com/Vinicius-Delta/tierlist-app/releases/latest)**

![Tier board with silent films ranked from S to F](docs/screenshots/board.jpg)

| Import an IMDb CSV | Export the board as JPG |
| --- | --- |
| ![Import dialog previewing 18 movies from a CSV](docs/screenshots/import.jpg) | ![Export dialog with a preview of the full board](docs/screenshots/export.jpg) |

![Wrapped preview with four story cards made from the ranking](docs/screenshots/wrapped.jpg)

*Example list. The film posters are from the 1920s, listed as public domain on [Wikimedia Commons](https://commons.wikimedia.org/).*

**Stack:** Electron, React, TypeScript, Vite, Zustand, dnd-kit

## Run locally

```bash
npm install
npm run dev
```

Run the tests with `npm test`.

## Build for Windows

```bash
npm run package
```

This writes two files to `release/`:

- **`Tierlist-<version>-Setup.exe`**: installer. Lists are saved in `%APPDATA%\Tierlist` and kept when you update or uninstall.
- **`Tierlist-<version>-portable.zip`**: unzip and run `Tierlist.exe`. Lists are saved in a `data` folder next to it.

The builds are unsigned, so Windows may show a SmartScreen warning.

## License

[MIT](LICENSE)
