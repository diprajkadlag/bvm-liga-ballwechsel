import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useCaptainAuth } from '../../context/CaptainAuthContext';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button, IconButton } from '../../design/Button';
import '../../design/captain.css';
import { Dialog } from '../../design/Dialog';
import { Note } from '../../design/States';

/** Asks for the team PIN before a captain can enter lineups and scores. */
export function CaptainPinModal() {
  const { isPinModalOpen, closePinModal } = useCaptainAuth();
  return (
    <Dialog isOpen={isPinModalOpen} title="Kapitän-Modus" onClose={closePinModal}>
      <PinForm />
    </Dialog>
  );
}

function PinForm() {
  const { unlockWithPin } = useCaptainAuth();
  const { clubConfig } = useLeagueData();
  const [pin, setPin] = useState('');
  const [isVisible, setIsVisible] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const failedAttempts = useRef(0);
  const lockedUntil = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const errorId = useId();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (waitSeconds <= 0) return undefined;
    const timer = window.setInterval(() => {
      const remaining = Math.ceil((lockedUntil.current - Date.now()) / 1000);
      if (remaining <= 0) {
        setWaitSeconds(0);
        setError(null);
      } else {
        setWaitSeconds(remaining);
        setError(`Zu viele Versuche. Warte noch ${remaining} Sekunden.`);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [waitSeconds]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const now = Date.now();
    if (lockedUntil.current > now) {
      const seconds = Math.ceil((lockedUntil.current - now) / 1000);
      setWaitSeconds(seconds);
      setError(`Zu viele Versuche. Warte noch ${seconds} Sekunden.`);
      return;
    }
    if (pin.trim().length < 4) {
      setError('Bitte mindestens 4 Zeichen eingeben.');
      return;
    }
    setIsChecking(true);
    setError(null);
    // On success, the dialog closes and this form unmounts
    const isUnlocked = await unlockWithPin(pin, rememberDevice);
    if (isUnlocked) return;
    setIsChecking(false);
    failedAttempts.current += 1;
    if (failedAttempts.current >= 5) {
      lockedUntil.current = Date.now() + 15_000;
      setWaitSeconds(15);
      setError('Zu viele Versuche. Warte 15 Sekunden.');
    } else {
      setError('Diese PIN stimmt nicht. Versuche es noch einmal.');
    }
    setPin('');
    inputRef.current?.focus();
  };

  const digitsOnly = clubConfig?.pinAuth.digitsOnly ?? true;

  return (
    <form onSubmit={submit} className="space-y-5">
      <p>Mit der PIN deiner Mannschaft trägst du Aufstellungen und Ergebnisse ein.</p>
      <div>
        <label htmlFor={inputId} className="bw-label">
          Team-PIN
        </label>
        <div className="relative">
          <input
            ref={inputRef}
            id={inputId}
            type={isVisible ? 'text' : 'password'}
            inputMode={digitsOnly ? 'numeric' : 'text'}
            autoComplete="one-time-code"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={error !== null}
            aria-describedby={error ? errorId : undefined}
            placeholder="••••"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            className={`bw-input bw-input-pin bw-cap-pin-input ${pin.length > 8 ? 'is-long' : ''}`}
          />
          <IconButton
            icon={isVisible ? 'eyeOff' : 'eye'}
            label={isVisible ? 'PIN verbergen' : 'PIN anzeigen'}
            className="absolute right-1.5 top-1/2 -translate-y-1/2"
            onClick={() => setIsVisible((before) => !before)}
          />
        </div>
        {error && (
          <div id={errorId} role="alert" className="mt-3">
            <Note tone="bad">{error}</Note>
          </div>
        )}
      </div>
      <label className="bw-cap-check">
        <input
          type="checkbox"
          checked={rememberDevice}
          onChange={(event) => setRememberDevice(event.target.checked)}
        />
        <span>Auf diesem Gerät merken</span>
      </label>
      <Button kind="main" type="submit" disabled={isChecking} className="w-full">
        {isChecking
          ? 'PIN wird geprüft'
          : waitSeconds > 0
            ? `Warte noch ${waitSeconds} s`
            : 'Entsperren'}
      </Button>
    </form>
  );
}
