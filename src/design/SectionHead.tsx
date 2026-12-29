import type { ReactNode } from 'react';

interface SectionHeadProps {
  title: string;
  id?: string;
  /** One sentence that helps to read the part below. */
  lead?: ReactNode;
  /** One link or button on the same line. */
  action?: ReactNode;
}

/** Title of a part of the page. No small label above it, no line below it. */
export function SectionHead({ title, id, lead, action }: SectionHeadProps) {
  return (
    <div className="bw-section-head">
      <div className="min-w-0">
        <h2 id={id} className="bw-title">
          {title}
        </h2>
        {lead && <p className="bw-small mt-1">{lead}</p>}
      </div>
      {action}
    </div>
  );
}
