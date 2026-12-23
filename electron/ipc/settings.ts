import { testSgdbKey } from '../sgdb';
import type { Storage } from '../storage';
import { testTmdbKey } from '../tmdb';
import { handleIpc } from './typed';
import { assertOptionalString, assertSettingsInput } from './validation';

export function registerSettingsHandlers(storage: Storage): void {
  handleIpc('settings:get', async () => storage.getSettingsSummary());

  handleIpc('settings:set', async (_event, rawInput) => {
    const input = assertSettingsInput(rawInput);
    return storage.saveSettings(input);
  });

  handleIpc('settings:testTmdb', async (_event, rawTmdbKey) => {
    const validatedKey = assertOptionalString(rawTmdbKey, 'tmdbKey', 2048);
    const keyToTest = validatedKey?.trim() || (await storage.readTmdbKey());
    return testTmdbKey(keyToTest);
  });

  handleIpc('settings:testSgdb', async (_event, rawSgdbKey) => {
    const validatedKey = assertOptionalString(rawSgdbKey, 'sgdbKey', 2048);
    const keyToTest = validatedKey?.trim() || (await storage.readSgdbKey());
    return testSgdbKey(keyToTest);
  });
}
