import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { useTripDraft } from '../trip-draft';
import { Avatar } from '../components/Avatar';
import { ConfirmDialog } from '../components/ConfirmDialog';

type Status = { tone: 'ok' | 'error'; text: string } | null;

/** Pictures are cut to a centred square and shrunk in the browser before they are sent. */
async function squarePicture(file: File, size = 320): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type))
    throw new Error('Choose a JPEG, PNG or WebP picture.');
  if (file.size > 15_000_000) throw new Error('This picture is too large. Choose one under 15 MB.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This picture could not be read. Try another one.');
  });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot prepare the picture.');
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.86);
}

function message(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function fieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiError && error.fields ? error.fields : {};
}

export function AccountSettings() {
  const { user, post, refresh, signOut } = useAuth();
  const { hasChanges } = usePlanner();
  const { input, planId } = useTripDraft();
  const navigate = useNavigate();
  const picker = useRef<HTMLInputElement>(null);
  const [pictureStatus, setPictureStatus] = useState<Status>(null);
  const [pictureBusy, setPictureBusy] = useState(false);
  const [name, setName] = useState(user?.full_name ?? '');
  const [nameStatus, setNameStatus] = useState<Status>(null);
  const [nameBusy, setNameBusy] = useState(false);
  const [passwords, setPasswords] = useState({ current: '', next: '', repeat: '' });
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordStatus, setPasswordStatus] = useState<Status>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [leaveError, setLeaveError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteEmail, setDeleteEmail] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState<'name' | 'password' | null>(null);
  if (!user) return null;
  const open = (row: 'name' | 'password') => {
    setEditing(row);
    setNameStatus(null);
    setPasswordStatus(null);
    setName(user.full_name);
    setPasswords({ current: '', next: '', repeat: '' });
    setPasswordErrors({});
  };
  const close = () => setEditing(null);
  const draft =
    !planId &&
    !!(
      input.destination_id ||
      input.start_date ||
      input.end_date ||
      input.budget_amount ||
      input.interest_ids.length
    );

  async function choosePicture(file: File | undefined) {
    if (!file) return;
    setPictureBusy(true);
    setPictureStatus(null);
    try {
      const image = await squarePicture(file);
      await post('/account/avatar/save', { image });
      await refresh();
      setPictureStatus({ tone: 'ok', text: 'Picture saved.' });
    } catch (e) {
      setPictureStatus({ tone: 'error', text: message(e, 'The picture could not be saved.') });
    } finally {
      setPictureBusy(false);
      if (picker.current) picker.current.value = '';
    }
  }

  async function removePicture() {
    setPictureBusy(true);
    setPictureStatus(null);
    try {
      await post('/account/avatar/remove', {});
      await refresh();
      setPictureStatus({ tone: 'ok', text: 'Picture removed.' });
    } catch (e) {
      setPictureStatus({ tone: 'error', text: message(e, 'The picture could not be removed.') });
    } finally {
      setPictureBusy(false);
    }
  }

  async function saveName(event: FormEvent) {
    event.preventDefault();
    setNameBusy(true);
    setNameStatus(null);
    try {
      await post('/account/name', { full_name: name });
      await refresh();
      setNameStatus({ tone: 'ok', text: 'Name saved.' });
      setEditing(null);
    } catch (e) {
      setNameStatus({
        tone: 'error',
        text: fieldErrors(e).full_name ?? message(e, 'Your name could not be saved.'),
      });
    } finally {
      setNameBusy(false);
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordBusy(true);
    setPasswordErrors({});
    setPasswordStatus(null);
    try {
      await post('/account/password', {
        current_password: passwords.current,
        new_password: passwords.next,
        confirm_password: passwords.repeat,
      });
      await refresh();
      setPasswords({ current: '', next: '', repeat: '' });
      setPasswordStatus({ tone: 'ok', text: 'Password changed.' });
      setEditing(null);
    } catch (e) {
      setPasswordErrors(fieldErrors(e));
      setPasswordStatus({ tone: 'error', text: message(e, 'Your password could not be changed.') });
    } finally {
      setPasswordBusy(false);
    }
  }

  async function leave() {
    setLeaving(true);
    try {
      await signOut();
      navigate('/', { replace: true });
    } catch (e) {
      setLeaveError(message(e, 'Sign-out failed. Try again.'));
      setLeaving(false);
      setLeaveConfirm(false);
    }
  }

  async function deleteAccount() {
    setDeleting(true);
    setDeleteError('');
    try {
      await post('/account/delete', { confirm_email: deleteEmail });
      // Leave the signed-in page first, so the sign-in gate does not catch the refresh.
      navigate('/', { replace: true });
      await refresh();
    } catch (e) {
      setDeleteError(
        fieldErrors(e).confirm_email ?? message(e, 'Your account could not be deleted.'),
      );
      setDeleting(false);
    }
  }

  const changed = name.trim() !== user.full_name;
  return (
    <section className="planner-page account-settings">
      <Link className="back-link" to="/account">
        ← Account
      </Link>
      <h1>Settings</h1>

      <section className="settings-card" aria-labelledby="settings-account">
        <h2 id="settings-account" className="settings-group">
          Account
        </h2>
        <div className="settings-row">
          <Avatar user={user} size={48} />
          <div className="settings-row-text">
            <strong>Picture</strong>
            <Note status={pictureStatus} />
          </div>
          <div className="settings-row-actions">
            {user.avatar_version ? (
              <button
                type="button"
                className="text-button"
                disabled={pictureBusy}
                onClick={() => void removePicture()}
              >
                Remove
              </button>
            ) : null}
            <button
              type="button"
              className="button secondary small"
              disabled={pictureBusy}
              onClick={() => picker.current?.click()}
              aria-label={user.avatar_version ? 'Change picture' : 'Add a picture'}
            >
              {pictureBusy ? 'Saving…' : user.avatar_version ? 'Change' : 'Add'}
            </button>
          </div>
          <input
            ref={picker}
            className="visually-hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Profile picture"
            tabIndex={-1}
            onChange={(e) => void choosePicture(e.target.files?.[0])}
          />
        </div>

        <div className="settings-row" data-open={editing === 'name' || undefined}>
          <div className="settings-row-text">
            <strong>Name</strong>
            {editing === 'name' ? null : <span>{user.full_name}</span>}
            <Note status={nameStatus} />
          </div>
          {editing === 'name' ? (
            <form className="settings-edit" onSubmit={(e) => void saveName(e)} noValidate>
              <label className="visually-hidden" htmlFor="settings-name">
                Name
              </label>
              <input
                id="settings-name"
                value={name}
                maxLength={100}
                autoComplete="name"
                autoFocus
                onChange={(e) => {
                  setName(e.target.value);
                  setNameStatus(null);
                }}
              />
              <div className="settings-row-actions">
                <button type="button" className="text-button" onClick={() => close()}>
                  Cancel
                </button>
                <button className="button small" disabled={nameBusy || !changed || !name.trim()}>
                  {nameBusy ? 'Saving…' : 'Save name'}
                </button>
              </div>
            </form>
          ) : (
            <div className="settings-row-actions">
              <button type="button" className="button secondary small" onClick={() => open('name')}>
                Edit
              </button>
            </div>
          )}
        </div>

        <div className="settings-row">
          <div className="settings-row-text">
            <strong>Email</strong>
            <span>{user.email}</span>
          </div>
          <span className="settings-pill" data-ok={user.email_verified !== false}>
            {user.email_verified === false ? 'Not confirmed' : 'Confirmed'}
          </span>
        </div>

        {user.google ? (
          <div className="settings-row">
            <div className="settings-row-text">
              <strong>Google</strong>
            </div>
            <span className="settings-pill" data-ok="true">
              Connected
            </span>
          </div>
        ) : null}

        <div className="settings-row" data-open={editing === 'password' || undefined}>
          <div className="settings-row-text">
            <strong>Password</strong>
            {editing === 'password' ? null : <span aria-hidden="true">••••••••</span>}
            {editing === 'password' ? null : <Note status={passwordStatus} />}
          </div>
          {editing === 'password' ? (
            <form className="settings-edit" onSubmit={(e) => void savePassword(e)} noValidate>
              <PasswordField
                id="settings-current"
                label="Current password"
                autoComplete="current-password"
                value={passwords.current}
                error={passwordErrors.current_password}
                onChange={(current) => setPasswords({ ...passwords, current })}
              />
              <PasswordField
                id="settings-new"
                label="New password"
                placeholder="At least 8 characters"
                autoComplete="new-password"
                value={passwords.next}
                error={passwordErrors.new_password}
                onChange={(next) => setPasswords({ ...passwords, next })}
              />
              <PasswordField
                id="settings-repeat"
                label="Confirm new password"
                autoComplete="new-password"
                value={passwords.repeat}
                error={passwordErrors.confirm_password}
                onChange={(repeat) => setPasswords({ ...passwords, repeat })}
              />
              {passwordStatus?.tone === 'error' ? <Note status={passwordStatus} /> : null}
              <div className="settings-row-actions">
                <button type="button" className="text-button" onClick={() => close()}>
                  Cancel
                </button>
                <button
                  className="button small"
                  disabled={
                    passwordBusy || !passwords.current || !passwords.next || !passwords.repeat
                  }
                >
                  {passwordBusy ? 'Changing…' : 'Change password'}
                </button>
              </div>
            </form>
          ) : (
            <div className="settings-row-actions">
              <button
                type="button"
                className="button secondary small"
                onClick={() => open('password')}
                aria-label="Change password"
              >
                Change
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="settings-card" aria-label="Session">
        <div className="settings-row">
          <div className="settings-row-text">
            <strong>Sign out</strong>
            {leaveError ? (
              <p role="alert" className="form-error">
                {leaveError}
              </p>
            ) : null}
          </div>
          <div className="settings-row-actions">
            <button
              type="button"
              className="button secondary small"
              disabled={leaving}
              onClick={() => (hasChanges || draft ? setLeaveConfirm(true) : void leave())}
            >
              {leaving ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
        <div className="settings-row" data-danger>
          <div className="settings-row-text">
            <strong>Delete account</strong>
            <span>Trips, ratings and picture go for good.</span>
          </div>
          <div className="settings-row-actions">
            <button
              type="button"
              className="button danger small"
              onClick={() => setDeleteOpen(true)}
            >
              Delete my account
            </button>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={leaveConfirm}
        title="Sign out with unsaved changes?"
        confirmLabel="Sign out"
        cancelLabel="Keep working"
        busy={leaving}
        onCancel={() => setLeaveConfirm(false)}
        onConfirm={() => void leave()}
      >
        <p>
          Your unsaved working details will be cleared. Trips already saved to your account will
          remain available after you sign in again.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={deleteOpen}
        title="Delete your account?"
        confirmLabel="Delete forever"
        cancelLabel="Keep my account"
        busy={deleting}
        onCancel={() => {
          setDeleteOpen(false);
          setDeleteEmail('');
          setDeleteError('');
        }}
        onConfirm={() => void deleteAccount()}
      >
        <p>This cannot be undone.</p>
        <label htmlFor="delete-email">Type your email address to confirm</label>
        <input
          id="delete-email"
          type="email"
          autoComplete="off"
          value={deleteEmail}
          onChange={(e) => setDeleteEmail(e.target.value)}
        />
        {deleteError ? (
          <p role="alert" className="form-error">
            {deleteError}
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}

function PasswordField(props: {
  id: string;
  label: string;
  placeholder?: string;
  autoComplete: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const described = props.error ? `${props.id}-error` : undefined;
  return (
    <div className="settings-field">
      <label htmlFor={props.id}>{props.label}</label>
      <input
        id={props.id}
        type="password"
        autoComplete={props.autoComplete}
        value={props.value}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={described}
        placeholder={props.placeholder}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.error ? (
        <small id={`${props.id}-error`} className="field-error">
          {props.error}
        </small>
      ) : null}
    </div>
  );
}

function Note({ status }: { status: Status }) {
  if (!status) return null;
  return (
    <p
      className={status.tone === 'error' ? 'form-error' : 'settings-ok'}
      role={status.tone === 'error' ? 'alert' : 'status'}
    >
      {status.text}
    </p>
  );
}
