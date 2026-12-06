import { useRef, useState, type ChangeEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { downloadFile } from '../planner/download';
import { parseBackup, rawSavedData } from '../planner/storage';
import { ConfirmDialog } from '../components/ConfirmDialog';
export function BrowserStorage() {
  const { user, signOut } = useAuth();
  const { saved, plan, storageError, workKept, importTrips, repair, clearSaved, hasChanges } =
    usePlanner();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false),
    [status, setStatus] = useState(''),
    [error, setError] = useState(''),
    [pending, setPending] = useState<'remove' | 'repair' | 'leave' | null>(null);
  const fileInput = useRef<HTMLInputElement>(null),
    feedback = useRef<HTMLDivElement>(null);
  if (!user) return <Navigate to="/login?next=account" replace />;
  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : 'The action could not be completed.');
    setStatus('');
    requestAnimationFrame(() => feedback.current?.focus());
  }
  function backup() {
    downloadFile(
      `itinerary-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(
        {
          format: 'itinerary-backup',
          version: 1,
          exported_at: new Date().toISOString(),
          trips: saved,
        },
        null,
        2,
      ),
      'application/json',
    );
    setStatus('Backup downloaded. It contains your saved browser copies.');
  }
  async function restore(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    setStatus('Reading backup…');
    try {
      if (file.size > 5_000_000) throw new Error('Choose a backup smaller than 5 MB.');
      const trips = parseBackup(await file.text());
      const count = await importTrips(trips);
      setStatus(
        count
          ? `${count} ${count === 1 ? 'trip imported' : 'trips imported'}. Existing copies were kept.`
          : 'All trips in this backup are already saved.',
      );
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }
  async function confirm() {
    setBusy(true);
    try {
      if (pending === 'repair') {
        await repair();
        setStatus('Readable trips kept. The saved list has been repaired.');
      } else if (pending === 'remove') {
        await clearSaved();
        setStatus('Saved copies removed. Your open working itinerary is still available.');
      } else {
        await signOut();
        navigate('/', { replace: true });
      }
      setPending(null);
      setError('');
    } catch (e) {
      fail(e);
      setPending(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-page planner-page">
      <div className="page-heading-row">
        <div>
          <h1>Browser storage</h1>
          <p>Your trips are stored on this device. No account is required.</p>
        </div>
        <Link className="text-link" to="/my-trips">
          View saved trips
        </Link>
      </div>
      {error ? (
        <div ref={feedback} tabIndex={-1} className="form-error" role="alert">
          {error}
        </div>
      ) : null}
      {status ? (
        <p className="success-note" role="status">
          {status}
        </p>
      ) : null}
      <section className="storage-summary">
        <div>
          <h2>Guest access</h2>
          <p>
            Saved copies stay in this browser after you leave guest mode. The working itinerary and
            trip details are kept in this tab while you use it.
          </p>
          <p>
            Anyone using this browser can open these trips. To move them to another device or
            browser, download a backup.
          </p>
        </div>
        <dl>
          <div>
            <dt>Saved trips</dt>
            <dd>{saved.length}</dd>
          </div>
          <div>
            <dt>Working itinerary</dt>
            <dd>{plan ? (hasChanges ? 'Unsaved changes' : 'Saved copy open') : 'None open'}</dd>
          </div>
          <div>
            <dt>Working copy storage</dt>
            <dd>{workKept ? 'Available in this tab' : 'Unavailable'}</dd>
          </div>
        </dl>
      </section>
      <section className="storage-section">
        <div>
          <h2>Back up saved trips</h2>
          <p>
            Download a file containing all saved copies. Changes in an unsaved working itinerary are
            not included.
          </p>
        </div>
        <button className="button secondary" disabled={!saved.length || busy} onClick={backup}>
          Download backup
        </button>
      </section>
      <section className="storage-section">
        <div>
          <h2>Restore a backup</h2>
          <p>
            Choose an Itinerary backup file. Existing saved trips are kept. Different versions are
            imported as separate copies.
          </p>
          <label className="visually-hidden" htmlFor="backup-file">
            Trip backup file
          </label>
          <input
            id="backup-file"
            className="backup-file"
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            disabled={busy || !!storageError}
            onChange={(event) => void restore(event)}
          />
          <p className="field-hint">
            JSON backup · Up to 5 MB · Up to 100 saved trips in this browser
          </p>
        </div>
      </section>
      {storageError ? (
        <section className="storage-recovery">
          <h2>Saved data needs attention</h2>
          <p>{storageError}</p>
          <p>
            Download the original data before repairing the list. Repair keeps every trip that can
            be read.
          </p>
          <div className="action-row">
            <button
              className="button secondary"
              onClick={() => {
                try {
                  downloadFile('itinerary-browser-data.txt', rawSavedData(user.user_id));
                } catch (e) {
                  fail(e);
                }
              }}
            >
              Download original data
            </button>
            <button className="text-button" onClick={() => setPending('repair')}>
              Repair saved list
            </button>
          </div>
        </section>
      ) : null}
      <section className="storage-section storage-danger">
        <div>
          <h2>Remove saved copies</h2>
          <p>
            This clears the saved list in this browser. An open working itinerary stays open.
            Download a backup first if you want to keep these copies.
          </p>
        </div>
        <button
          className="text-button remove-action"
          disabled={!saved.length || busy || !!storageError}
          onClick={() => setPending('remove')}
        >
          Remove all saved copies
        </button>
      </section>
      <section className="storage-section">
        <div>
          <h2>Leave guest mode</h2>
          <p>
            This closes the guest session and clears working details in this tab. Saved browser
            copies stay available.
          </p>
        </div>
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => {
            setPending('leave');
          }}
        >
          Leave guest mode
        </button>
      </section>
      <p className="account-help">
        For planning, estimates and account access, see <Link to="/help">Help</Link>.
      </p>
      <ConfirmDialog
        open={pending !== null}
        title={
          pending === 'repair'
            ? 'Repair the saved list?'
            : pending === 'remove'
              ? 'Remove all saved copies?'
              : 'Leave guest mode?'
        }
        confirmLabel={
          pending === 'repair'
            ? 'Keep readable trips and repair'
            : pending === 'remove'
              ? 'Remove saved copies'
              : 'Leave guest mode'
        }
        cancelLabel="Keep working"
        destructive
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => void confirm()}
      >
        <p>
          {pending === 'repair'
            ? 'Unreadable entries will be removed. The trips that can be read will stay saved. Download the original data first if you need to keep it.'
            : pending === 'remove'
              ? `${saved.length} saved browser ${saved.length === 1 ? 'copy will' : 'copies will'} be removed. Your open working itinerary is kept.`
              : 'Unsaved working details in this tab will be cleared. Saved copies will stay in My trips.'}
        </p>
      </ConfirmDialog>
    </section>
  );
}
