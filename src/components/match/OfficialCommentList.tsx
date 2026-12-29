import { useOfficialComments } from '../../context/OfficialCommentsContext';
import { ButtonAnchor } from '../../design/Button';
import { clock } from '../../design/format';
import { formatGermanDate } from '../../domain/timezone';

/** Builds the official dbv.turnier.de URL for a match id, if available. */
export function useOfficialMatchUrl(tieId: string): string | null {
  const { matchUrl } = useOfficialComments();
  const matchNumber = tieId.match(/-m(\d+)$/)?.[1];
  return matchUrl && matchNumber ? `${matchUrl}${matchNumber}` : null;
}

interface OfficialCommentListProps {
  tieId: string;
  /** Hides the turnier.de link at the bottom when the section head already shows it. */
  hideLink?: boolean;
}

/** All comments below a match on turnier.de in full length, newest first. */
export function OfficialCommentList({
  tieId,
  hideLink = false,
}: OfficialCommentListProps) {
  const { comments } = useOfficialComments();
  const list = comments[tieId] ?? [];
  const officialUrl = useOfficialMatchUrl(tieId);

  return (
    <div className="space-y-4">
      <ol className="bw-comments">
        {list.map((comment, index) => (
          <li
            key={`${comment.postedAt}-${index}`}
            className="bw-comment"
          >
            <p className="bw-comment-text">{comment.text}</p>
            <p className="bw-comment-meta">
              <span className="bw-comment-author">{comment.author}</span>
              <time dateTime={comment.postedAt}>
                {formatGermanDate(comment.postedAt)}, {clock(comment.postedAt)}
              </time>
            </p>
          </li>
        ))}
      </ol>

      {!hideLink && officialUrl && (
        <ButtonAnchor kind="quiet" icon="external" href={officialUrl}>
          Begegnung auf turnier.de öffnen
        </ButtonAnchor>
      )}
    </div>
  );
}
