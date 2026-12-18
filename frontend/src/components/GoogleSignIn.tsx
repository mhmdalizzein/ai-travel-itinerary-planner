import { useEffect, useRef, useState } from 'react';

type GoogleIdentity = {
  accounts: {
    id: {
      initialize: (options: {
        client_id: string;
        callback: (response: { credential?: string }) => void;
        ux_mode?: 'popup';
        context?: 'signin' | 'signup';
      }) => void;
      renderButton: (element: HTMLElement, options: Record<string, string | number>) => void;
    };
  };
};
declare global {
  interface Window {
    google?: GoogleIdentity;
  }
}

let script: Promise<void> | null = null;
/** Loads Google Identity Services once, only on pages that show the button. */
function loadGoogle() {
  script ??= new Promise<void>((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://accounts.google.com/gsi/client?hl=en';
    tag.async = true;
    tag.onload = () => resolve();
    tag.onerror = () => {
      script = null;
      reject(new Error('Google sign-in could not load.'));
    };
    document.head.append(tag);
  });
  return script;
}

export function GoogleSignIn({
  clientId,
  register,
  disabled,
  onCredential,
}: {
  clientId: string;
  register: boolean;
  disabled: boolean;
  onCredential: (credential: string) => void;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const handler = useRef(onCredential);
  handler.current = onCredential;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stopped = false;
    loadGoogle()
      .then(() => {
        if (stopped || !slot.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          ux_mode: 'popup',
          context: register ? 'signup' : 'signin',
          callback: ({ credential }) => credential && handler.current(credential),
        });
        window.google.accounts.id.renderButton(slot.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: register ? 'signup_with' : 'continue_with',
          width: Math.min(slot.current.clientWidth || 360, 400),
          // The site is in English; without this Google uses the browser's language.
          locale: 'en',
        });
      })
      .catch(() => !stopped && setFailed(true));
    return () => {
      stopped = true;
    };
  }, [clientId, register]);
  return (
    <div className="google-sign-in" aria-disabled={disabled}>
      {failed ? (
        <p className="field-hint">Google sign-in couldn’t load. Use your email below.</p>
      ) : (
        <div ref={slot} className="google-button-slot" />
      )}
      <p className="auth-divider">
        <span>or use your email</span>
      </p>
    </div>
  );
}
