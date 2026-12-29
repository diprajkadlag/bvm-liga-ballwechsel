import { useOfficialComments } from '../../context/OfficialCommentsContext';
import { clock, dayShort } from '../../design/format';
import { Icon } from '../../design/Icon';
import { collectTieNotes } from '../../domain/tieNotes';
import type { Tie } from '../../types/domain';

interface TurnierCommentsProps {
  tieId: string;
  /** Optional tie to also show walkover / discipline remarks above the comments. */
  tie?: Tie;
}

/**
 * Full, untruncated comments from dbv.turnier.de (newest first) in the
 * Ballwechsel layout. Never cuts text with an ellipsis.
 */
export function TurnierComments({ tieId, tie }: TurnierCommentsProps) {
  const { comments, matchUrl } = useOfficialComments();
  const list = comments[tieId] ?? [];
  const remarks = tie ? collectTieNotes(tie) : [];
  const matchNumber = tieId.match(/-m(\d+)$/)?.[1];

  return (
    <div className="bw-sp-comments">
      {remarks.length > 0 && (
        <div className="bw-sp-remark mb-3">
          {remarks.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}

      {list.length > 0 && (
        <>
          <p className="bw-sp-comments-head">Kommentare auf turnier.de</p>
          <ol className="bw-sp-comment-list">
          {list.map((comment) => (
            <li
              key={`${comment.postedAt}-${comment.author}-${comment.text.slice(0, 32)}`}
              className="bw-sp-comment"
            >
              <p className="bw-sp-comment-text">{comment.text}</p>
              <p className="bw-sp-comment-meta">
                <strong>{comment.author}</strong>,{' '}
                <time dateTime={comment.postedAt}>
                  {dayShort(comment.postedAt)}, {clock(comment.postedAt)}
                </time>
              </p>
            </li>
          ))}
          </ol>
        </>
      )}

      {matchNumber && matchUrl && (
        <p className="mt-2">
          <a
            href={`${matchUrl}${matchNumber}`}
            target="_blank"
            rel="noopener noreferrer"
            className="bw-sp-card-act"
          >
            <span>Begegnung auf turnier.de öffnen</span>
            <Icon name="external" size={16} />
          </a>
        </p>
      )}
    </div>
  );
}
