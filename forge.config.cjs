const { FusesPlugin } = require('@electron-forge/plugin-fuses');
const { FuseV1Options, FuseVersion } = require('@electron/fuses');

const ALLOWED_PACKAGED_PATHS = [
  '/package.json',
  '/dist',
  '/dist-electron',
  '/resources/icon.png',
];

module.exports = {
  packagerConfig: {
    name: 'Tierlist',
    executableName: 'Tierlist',
    asar: true,
    icon: './resources/icon',
    ignore: (filePath) => {
      if (!filePath) return false;
      return !ALLOWED_PACKAGED_PATHS.some(
        (allowed) =>
          filePath === allowed ||
          filePath.startsWith(`${allowed}/`) ||
          allowed.startsWith(`${filePath}/`)
      );
    },
  },
  rebuildConfig: {},
  makers: [],
  plugins: [
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};
