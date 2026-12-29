import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';

/**
 * A line of buttons that scrolls sideways on a phone. It brings the chosen
 * button into view when the choice changes.
 */
export function ScrollRow({
  children,
  active,
  className = '',
  ...rest
}: {
  children: ReactNode;
  /** Value of the chosen button. A new value scrolls it into view. */
  active?: string | null;
  className?: string;
  role?: string;
  'aria-label'?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = ref.current;
    const chosen = row?.querySelector<HTMLElement>(
      '[aria-pressed="true"], [aria-selected="true"]',
    );
    if (!row || !chosen) return;
    const left = chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2;
    row.scrollLeft = Math.max(0, left);
  }, [active]);
  return (
    <div ref={ref} className={`bw-scroll ${className}`} {...rest}>
      {children}
    </div>
  );
}

export interface ChipOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Number of results behind this choice. */
  count?: number;
}

interface ChipsProps<T extends string> {
  label: string;
  options: readonly ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** Filter chips: exactly one is chosen. The chosen chip is navy. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: ChipsProps<T>) {
  return (
    <ScrollRow role="group" aria-label={label} active={value} className={className}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="bw-chip"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined && <span className="bw-chip-count">{option.count}</span>}
        </button>
      ))}
    </ScrollRow>
  );
}

export interface TabOption<T extends string> {
  value: T;
  label: string;
}

interface TabLineProps<T extends string> {
  label: string;
  tabs: readonly TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Id of the panel that the tabs control. */
  panelId: string;
}

/** Tabs that stand on the net cord. The shuttle marks the open tab. */
export function TabLine<T extends string>({
  label,
  tabs,
  value,
  onChange,
  panelId,
}: TabLineProps<T>) {
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const next = tabs[(index + step + tabs.length) % tabs.length];
    if (!step || !next) return;
    event.preventDefault();
    onChange(next.value);
    const list = event.currentTarget.parentElement;
    window.requestAnimationFrame(() =>
      list?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus(),
    );
  };
  return (
    <ScrollRow role="tablist" aria-label={label} active={value} className="bw-tabs">
      {tabs.map((tab, index) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          id={`${panelId}-${tab.value}`}
          aria-selected={tab.value === value}
          aria-controls={panelId}
          tabIndex={tab.value === value ? 0 : -1}
          className="bw-tab"
          onClick={() => onChange(tab.value)}
          onKeyDown={(event) => move(event, index)}
        >
          {tab.label}
        </button>
      ))}
    </ScrollRow>
  );
}
