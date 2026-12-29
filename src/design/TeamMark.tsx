import { TeamClubCrest } from '../components/brand/TeamClubCrest';
import { getTeamColor } from '../config/teamColors';
import type { Team } from '../types/domain';

type MarkTeam = Pick<Team, 'id' | 'category' | 'number' | 'badgeCode' | 'shortName'>;

interface TeamMarkProps {
  /** A team of BVM: its number in the team colour. */
  team?: MarkTeam;
  /** Another club: its crest. */
  clubName?: string;
  /** The match is cancelled: the plate is empty. */
  isOff?: boolean;
  className?: string;
}

/** "7" for BVM 7, "J1" for BVM J1 */
export function teamCode(team: MarkTeam): string {
  if (team.category === 'jugend') {
    return team.badgeCode || team.shortName.replace(/^BVM\s+/i, '').trim();
  }
  return String(team.number);
}

/**
 * The mark of a team: a round plate, like a player on the base line. BVM teams
 * show their number, other clubs show their crest. Set the size with a width
 * class or with the CSS variable `--mark`.
 */
export function TeamMark({ team, clubName, isOff = false, className = '' }: TeamMarkProps) {
  const state = isOff ? 'is-off' : '';
  if (team) {
    return (
      <span
        className={`bw-mark bw-mark-own ${state} ${className}`}
        style={isOff ? undefined : { color: getTeamColor(team).accentHex }}
        aria-hidden="true"
      >
        {teamCode(team)}
      </span>
    );
  }
  return (
    <span className={`bw-mark ${state} ${className}`} aria-hidden="true">
      <TeamClubCrest teamName={clubName ?? ''} isBare className="bw-mark-crest" />
    </span>
  );
}
