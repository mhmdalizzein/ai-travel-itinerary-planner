import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { useBlocker } from 'react-router-dom';
import { ConfirmDialog } from './ConfirmDialog';

const Forms = createContext<(id: string, dirty: boolean) => void>(() => {});
export function UnsavedForms({ children }: { children: ReactNode }) {
  const [forms, setForms] = useState<Record<string, boolean>>({});
  const dirty = Object.values(forms).some(Boolean);
  const [register] = useState(
    () => (id: string, value: boolean) =>
      setForms((current) => {
        if (!!current[id] === value) return current;
        const next = { ...current };
        if (value) next[id] = true;
        else delete next[id];
        return next;
      }),
  );
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  return (
    <Forms.Provider value={register}>
      {children}
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without applying changes?"
        confirmLabel="Discard and leave"
        cancelLabel="Keep editing"
        destructive
        onCancel={() => blocker.state === 'blocked' && blocker.reset()}
        onConfirm={() => blocker.state === 'blocked' && blocker.proceed()}
      >
        <p>The changes in this form have not been applied to your itinerary.</p>
      </ConfirmDialog>
    </Forms.Provider>
  );
}
export function useUnsavedForm(dirty: boolean) {
  const register = useContext(Forms),
    id = useId();
  useEffect(() => {
    register(id, dirty);
    return () => register(id, false);
  }, [register, id, dirty]);
}
