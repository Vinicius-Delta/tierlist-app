interface LoadBackupConfirmDialogProps {
  fileName: string;
  currentTabCount: number;
  incomingTabCount: number;
  onCancel: () => void;
  onConfirm: () => void;
}

function formatTabCount(count: number): string {
  return `${count} tab${count === 1 ? '' : 's'}`;
}

export function LoadBackupConfirmDialog({
  fileName,
  currentTabCount,
  incomingTabCount,
  onCancel,
  onConfirm,
}: LoadBackupConfirmDialogProps) {
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div
        className="modal-panel"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="load-backup-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h3 id="load-backup-title">Replace open tabs?</h3>
          <button type="button" className="btn outline" onClick={onCancel}>
            Cancel
          </button>
        </div>

        <div className="modal-body">
          <p className="backup-confirm-copy">
            Replace <strong>{formatTabCount(currentTabCount)}</strong> currently open with{' '}
            <strong>{formatTabCount(incomingTabCount)}</strong> from{' '}
            <code className="backup-file-name">{fileName}</code>?
          </p>
          <p className="backup-confirm-note">
            Your current open tabs will be overwritten and autosaved. Cached posters and local
            gallery images on this machine will not be deleted.
          </p>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn outline" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={onConfirm}>
            Replace tabs
          </button>
        </div>
      </div>
    </div>
  );
}
