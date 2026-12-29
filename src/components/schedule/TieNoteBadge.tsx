import { useOfficialComments } from '../../context/OfficialCommentsContext';
import { Icon } from '../../design/Icon';
import { collectTieNotes } from '../../domain/tieNotes';
import type { Tie } from '../../types/domain';

/** Number of remarks and turnier.de comments that wait on the match page. */
export function TieNoteBadge({ tie }: { tie: Tie }) {
  const { comments } = useOfficialComments();
  const total = collectTieNotes(tie).length + (comments[tie.id]?.length ?? 0);
  if (total === 0) return null;

  const label =
    total === 1
      ? '1 Kommentar oder Hinweis'
      : `${total} Kommentare und Hinweise`;

  return (
    <span className="bw-sp-notebadge" title={label}>
      <Icon name="info" size={14} />
      <span aria-hidden="true">{total}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
