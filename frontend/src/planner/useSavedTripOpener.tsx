import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePlanner } from './context';
import { ConfirmDialog } from '../components/ConfirmDialog';
export function useSavedTripOpener() {
  const { open, hasChanges } = usePlanner();
  const navigate = useNavigate();
  const [pending, setPending] = useState<string | null>(null),
    [error, setError] = useState('');
  async function perform(id: string) {
    try {
      await open(id);
      setError('');
      navigate('/itinerary');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This trip could not open.');
    }
  }
  function requestOpen(id: string) {
    if (hasChanges) setPending(id);
    else void perform(id);
  }
  const confirmation = (
    <ConfirmDialog
      open={pending !== null}
      title="Open the saved version?"
      confirmLabel="Open saved trip"
      cancelLabel="Keep editing"
      onCancel={() => setPending(null)}
      onConfirm={() => {
        const id = pending;
        setPending(null);
        if (id) void perform(id);
      }}
    >
      <p>
        Your open itinerary has unsaved changes. Opening a saved trip replaces the working version.
      </p>
    </ConfirmDialog>
  );
  return { requestOpen, confirmation, error };
}
