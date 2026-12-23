import { useEffect, useState } from 'react';
import { api, formatIpcError } from '@/lib/api';

interface SettingsDialogProps {
  onClose: () => void;
}

export function SettingsDialog({ onClose }: SettingsDialogProps) {
  const [hasTmdbKey, setHasTmdbKey] = useState(false);
  const [maskedTmdbKey, setMaskedTmdbKey] = useState<string | undefined>();
  const [draftTmdbKey, setDraftTmdbKey] = useState('');
  const [showTmdbKey, setShowTmdbKey] = useState(false);
  const [testingTmdb, setTestingTmdb] = useState(false);
  const [savingTmdb, setSavingTmdb] = useState(false);
  const [tmdbStatus, setTmdbStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const [hasSgdbKey, setHasSgdbKey] = useState(false);
  const [maskedSgdbKey, setMaskedSgdbKey] = useState<string | undefined>();
  const [draftSgdbKey, setDraftSgdbKey] = useState('');
  const [showSgdbKey, setShowSgdbKey] = useState(false);
  const [testingSgdb, setTestingSgdb] = useState(false);
  const [savingSgdb, setSavingSgdb] = useState(false);
  const [sgdbStatus, setSgdbStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.settings
      .get()
      .then((s) => {
        if (!cancelled) {
          setHasTmdbKey(s.hasTmdbKey);
          setMaskedTmdbKey(s.maskedTmdbKey);
          setHasSgdbKey(s.hasSgdbKey);
          setMaskedSgdbKey(s.maskedSgdbKey);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTmdbStatus({ ok: false, message: formatIpcError(err, 'Failed to load settings.') });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const applySummary = (s: {
    hasTmdbKey: boolean;
    maskedTmdbKey?: string;
    hasSgdbKey: boolean;
    maskedSgdbKey?: string;
  }) => {
    setHasTmdbKey(s.hasTmdbKey);
    setMaskedTmdbKey(s.maskedTmdbKey);
    setHasSgdbKey(s.hasSgdbKey);
    setMaskedSgdbKey(s.maskedSgdbKey);
  };

  const handleSaveTmdb = async () => {
    setSavingTmdb(true);
    setTmdbStatus(null);
    try {
      const next = await api.settings.set({ tmdbKey: draftTmdbKey.trim() });
      applySummary(next);
      setDraftTmdbKey('');
      setTmdbStatus({
        ok: true,
        message: next.hasTmdbKey ? 'TMDB key saved securely.' : 'TMDB key cleared.',
      });
    } catch (err) {
      setTmdbStatus({ ok: false, message: formatIpcError(err, 'Failed to save TMDB key.') });
    } finally {
      setSavingTmdb(false);
    }
  };

  const handleClearTmdb = async () => {
    setSavingTmdb(true);
    setTmdbStatus(null);
    try {
      const next = await api.settings.set({ tmdbKey: '' });
      applySummary(next);
      setDraftTmdbKey('');
      setTmdbStatus({ ok: true, message: 'TMDB key cleared.' });
    } catch (err) {
      setTmdbStatus({ ok: false, message: formatIpcError(err, 'Failed to clear TMDB key.') });
    } finally {
      setSavingTmdb(false);
    }
  };

  const handleTestTmdb = async () => {
    setTestingTmdb(true);
    setTmdbStatus(null);
    try {
      const res = await api.settings.testTmdb(draftTmdbKey.trim() || undefined);
      setTmdbStatus(res);
    } catch (err) {
      setTmdbStatus({ ok: false, message: formatIpcError(err, 'Failed to test TMDB key.') });
    } finally {
      setTestingTmdb(false);
    }
  };

  const handleSaveSgdb = async () => {
    setSavingSgdb(true);
    setSgdbStatus(null);
    try {
      const next = await api.settings.set({ sgdbKey: draftSgdbKey.trim() });
      applySummary(next);
      setDraftSgdbKey('');
      setSgdbStatus({
        ok: true,
        message: next.hasSgdbKey ? 'SteamGridDB key saved securely.' : 'SteamGridDB key cleared.',
      });
    } catch (err) {
      setSgdbStatus({ ok: false, message: formatIpcError(err, 'Failed to save SteamGridDB key.') });
    } finally {
      setSavingSgdb(false);
    }
  };

  const handleClearSgdb = async () => {
    setSavingSgdb(true);
    setSgdbStatus(null);
    try {
      const next = await api.settings.set({ sgdbKey: '' });
      applySummary(next);
      setDraftSgdbKey('');
      setSgdbStatus({ ok: true, message: 'SteamGridDB key cleared.' });
    } catch (err) {
      setSgdbStatus({ ok: false, message: formatIpcError(err, 'Failed to clear SteamGridDB key.') });
    } finally {
      setSavingSgdb(false);
    }
  };

  const handleTestSgdb = async () => {
    setTestingSgdb(true);
    setSgdbStatus(null);
    try {
      const res = await api.settings.testSgdb(draftSgdbKey.trim() || undefined);
      setSgdbStatus(res);
    } catch (err) {
      setSgdbStatus({ ok: false, message: formatIpcError(err, 'Failed to test SteamGridDB key.') });
    } finally {
      setTestingSgdb(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>Settings</h3>
          <button type="button" className="btn outline" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="modal-body">
          <div className="form-field">
            <label htmlFor="tmdb-key-input">TMDB API Key (v3 key or v4 read token)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="tmdb-key-input"
                type={showTmdbKey ? 'text' : 'password'}
                className="text-input"
                style={{ flex: 1 }}
                value={draftTmdbKey}
                onChange={(e) => setDraftTmdbKey(e.target.value)}
                placeholder={
                  hasTmdbKey ? `Saved: ${maskedTmdbKey}` : 'Paste your TMDB API key or read token…'
                }
              />
              <button
                type="button"
                className="btn outline"
                onClick={() => setShowTmdbKey((s) => !s)}
              >
                {showTmdbKey ? 'Hide' : 'Show'}
              </button>
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>
              Used for Movies, Animations, and TV Shows.{' '}
              {api.isElectron
                ? 'Stored encrypted locally via OS credential storage (Electron safeStorage).'
                : 'Browser dev mode: stored in localStorage for this origin.'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn outline"
              disabled={testingTmdb || (!draftTmdbKey.trim() && !hasTmdbKey)}
              onClick={handleTestTmdb}
            >
              {testingTmdb ? 'Testing…' : 'Test TMDB'}
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={savingTmdb || !draftTmdbKey.trim()}
              onClick={handleSaveTmdb}
            >
              {savingTmdb ? 'Saving…' : 'Save TMDB key'}
            </button>
            {hasTmdbKey && (
              <button
                type="button"
                className="btn outline"
                disabled={savingTmdb}
                onClick={handleClearTmdb}
              >
                Clear TMDB key
              </button>
            )}
          </div>

          {tmdbStatus && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                fontSize: 12.5,
                fontWeight: 600,
                background: tmdbStatus.ok ? '#eafaf2' : '#fdecef',
                color: tmdbStatus.ok ? '#0d8a55' : '#dc2646',
              }}
            >
              {tmdbStatus.message}
            </div>
          )}

          <hr style={{ border: 'none', borderTop: '1px solid var(--border, #e5e7eb)', margin: '4px 0' }} />

          <div className="form-field">
            <label htmlFor="sgdb-key-input">SteamGridDB API Key</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="sgdb-key-input"
                type={showSgdbKey ? 'text' : 'password'}
                className="text-input"
                style={{ flex: 1 }}
                value={draftSgdbKey}
                onChange={(e) => setDraftSgdbKey(e.target.value)}
                placeholder={
                  hasSgdbKey ? `Saved: ${maskedSgdbKey}` : 'Paste your SteamGridDB API key…'
                }
              />
              <button
                type="button"
                className="btn outline"
                onClick={() => setShowSgdbKey((s) => !s)}
              >
                {showSgdbKey ? 'Hide' : 'Show'}
              </button>
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>
              Used for Video Games vertical covers and galleries (600×900 preferred).{' '}
              {api.isElectron
                ? 'Stored encrypted locally alongside your TMDB key.'
                : 'Browser dev mode: stored in localStorage for this origin.'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn outline"
              disabled={testingSgdb || (!draftSgdbKey.trim() && !hasSgdbKey)}
              onClick={handleTestSgdb}
            >
              {testingSgdb ? 'Testing…' : 'Test SteamGridDB'}
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={savingSgdb || !draftSgdbKey.trim()}
              onClick={handleSaveSgdb}
            >
              {savingSgdb ? 'Saving…' : 'Save SteamGridDB key'}
            </button>
            {hasSgdbKey && (
              <button
                type="button"
                className="btn outline"
                disabled={savingSgdb}
                onClick={handleClearSgdb}
              >
                Clear SteamGridDB key
              </button>
            )}
          </div>

          {sgdbStatus && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                fontSize: 12.5,
                fontWeight: 600,
                background: sgdbStatus.ok ? '#eafaf2' : '#fdecef',
                color: sgdbStatus.ok ? '#0d8a55' : '#dc2646',
              }}
            >
              {sgdbStatus.message}
            </div>
          )}

          <div className="tmdb-attribution">
            <span className="tmdb-badge">TMDB</span>
            <span>
              This product uses the TMDB API but is not endorsed or certified by TMDB. Poster
              images and overviews are cached locally after lookup.
            </span>
          </div>

          <div className="tmdb-attribution">
            <span className="tmdb-badge" style={{ background: '#1b2838', color: '#66c0f4' }}>
              SGDB
            </span>
            <span>
              Video game covers and artwork are provided by SteamGridDB and cached locally after
              lookup.
            </span>
          </div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn outline" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
