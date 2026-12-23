# Tierlist

Local-first desktop app for ranking films and shows. Import an IMDb list as CSV, sort titles into tier lists by tab, and export them as JPG.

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
