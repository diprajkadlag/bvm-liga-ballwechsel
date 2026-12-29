import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { Icon } from './Icon';

interface FieldFrameProps {
  label: string;
  /** Hides the label from the eye when the place already says it. */
  isLabelHidden?: boolean;
  hint?: ReactNode;
  className?: string;
}

/** A choice from a list. White, with a border, at least 48 px high. */
export function SelectField({
  label,
  isLabelHidden = false,
  hint,
  className = '',
  children,
  id: ownId,
  ...rest
}: FieldFrameProps & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'>) {
  const autoId = useId();
  const id = ownId ?? autoId;
  return (
    <div className={`bw-field ${className}`}>
      <label htmlFor={id} className={isLabelHidden ? 'sr-only' : 'bw-label'}>
        {label}
      </label>
      <span className="bw-select">
        <select id={id} {...rest}>
          {children}
        </select>
        <Icon name="down" size={18} />
      </span>
      {hint && <p className="bw-hint">{hint}</p>}
    </div>
  );
}

/** One line of text or a number. */
export function TextField({
  label,
  isLabelHidden = false,
  hint,
  className = '',
  ...rest
}: FieldFrameProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'id'>) {
  const id = useId();
  return (
    <div className={`bw-field ${className}`}>
      <label htmlFor={id} className={isLabelHidden ? 'sr-only' : 'bw-label'}>
        {label}
      </label>
      <input id={id} className="bw-input" {...rest} />
      {hint && <p className="bw-hint">{hint}</p>}
    </div>
  );
}

interface SwitchProps {
  label: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}

/** Yes or no in a form. It counts when the person sends the form. */
export function CheckField({ label, isOn, onChange }: SwitchProps) {
  return (
    <label className="bw-check">
      <input
        type="checkbox"
        checked={isOn}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

/** On or off, at once. The shuttle lies on the side that counts. */
export function Switch({ label, isOn, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      className="bw-switch"
      onClick={() => onChange(!isOn)}
    >
      <span className="bw-switch-track" aria-hidden="true">
        <span className="bw-switch-ball" />
      </span>
      <span>{label}</span>
    </button>
  );
}
