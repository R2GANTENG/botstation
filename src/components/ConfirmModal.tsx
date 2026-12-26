import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { ModalPortal } from './ModalPortal';
import { useBotStation } from '../stores/useBotStationStore';
import { surface } from '../styles/theme';

export function ConfirmModal() {
  const { confirmDialog, closeConfirm } = useBotStation();
  const [typed, setTyped] = useState('');

  useEffect(() => {
    setTyped('');
  }, [confirmDialog]);

  if (!confirmDialog) return null;

  const needsTypeMatch = Boolean(confirmDialog.requireText);
  const canConfirm = !needsTypeMatch || typed.trim() === confirmDialog.requireText;

  return (
    <ModalPortal onClose={closeConfirm}>
      <div
        className={`w-full max-w-md rounded-xl p-6 shadow-2xl r2-modal-enter ${surface.panel}`}
        aria-labelledby="confirm-modal-title"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle
              className={`mt-0.5 h-5 w-5 shrink-0 ${
                confirmDialog.danger ? 'text-red-500' : 'text-amber-500'
              }`}
            />
            <div>
              <h2 id="confirm-modal-title" className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
                {confirmDialog.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                {confirmDialog.description}
              </p>
            </div>
          </div>
          <button
            onClick={closeConfirm}
            aria-label="Close confirmation dialog"
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/[0.08] dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {needsTypeMatch && (
          <div className="mt-4">
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Type <span className="font-mono text-zinc-900 dark:text-zinc-100">{confirmDialog.requireText}</span> to confirm
            </label>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={confirmDialog.requireText}
              className={`mt-1.5 font-mono ${surface.input}`}
              autoFocus
            />
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button onClick={closeConfirm} className={surface.btnSecondary}>
            Cancel
          </button>
          <button
            disabled={!canConfirm}
            onClick={() => {
              confirmDialog.onConfirm();
              closeConfirm();
            }}
            className={confirmDialog.danger ? surface.btnDanger : surface.btnPrimary}
          >
            {confirmDialog.confirmLabel}
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
