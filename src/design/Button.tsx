import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

/**
 * main = the one thing to do here (navy), plain = other actions (white),
 * quiet = an action inside text (underlined). A button names what happens.
 */
export type ButtonKind = 'main' | 'plain' | 'quiet';

interface CommonProps {
  kind?: ButtonKind;
  icon?: IconName;
  children: ReactNode;
  className?: string;
}

function classes(kind: ButtonKind, className: string): string {
  return `bw-btn bw-btn-${kind} ${className}`;
}

export function Button({
  kind = 'plain',
  icon,
  children,
  className = '',
  type = 'button',
  ...rest
}: CommonProps & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'className'>) {
  return (
    <button type={type} className={classes(kind, className)} {...rest}>
      {icon && <Icon name={icon} size={20} />}
      <span>{children}</span>
    </button>
  );
}

/** A link inside the app that looks like a button. */
export function ButtonLink({
  to,
  kind = 'plain',
  icon,
  children,
  className = '',
}: CommonProps & { to: string }) {
  return (
    <Link to={to} className={classes(kind, className)}>
      {icon && <Icon name={icon} size={20} />}
      <span>{children}</span>
    </Link>
  );
}

/** A link to another website. It opens in a new tab. */
export function ButtonAnchor({
  kind = 'plain',
  icon,
  children,
  className = '',
  ...rest
}: CommonProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children' | 'className'>) {
  return (
    <a
      target="_blank"
      rel="noopener noreferrer"
      className={classes(kind, className)}
      {...rest}
    >
      {icon && <Icon name={icon} size={20} />}
      <span>{children}</span>
    </a>
  );
}

/** A square button with only an icon. `label` is its name for everybody else. */
export function IconButton({
  icon,
  label,
  isFilled = false,
  className = '',
  ...rest
}: {
  icon: IconName;
  label: string;
  isFilled?: boolean;
  className?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`bw-icon-btn ${className}`}
      {...rest}
    >
      <Icon name={icon} isFilled={isFilled} />
    </button>
  );
}
