import { ScrollRow } from '../../design/Choice';
import { Icon } from '../../design/Icon';
import { TeamMark } from '../../design/TeamMark';
import type { Team } from '../../types/domain';

interface TeamPickerProps {
  teams: readonly Team[];
  /** Id of the chosen team, or null for "Alle". */
  value: string | null;
  onChange: (teamId: string | null) => void;
  myTeamId?: string | null;
  /** Shows "Alle" in front. */
  hasAll?: boolean;
  label?: string;
}

/** All teams next to each other, like players on the base line. */
export function TeamPicker({
  teams,
  value,
  onChange,
  myTeamId,
  hasAll = false,
  label = 'Mannschaft wählen',
}: TeamPickerProps) {
  return (
    <ScrollRow role="group" aria-label={label} active={value} className="bw-picker">
      {hasAll && (
        <button
          type="button"
          className="bw-pick bw-pick-all"
          aria-pressed={value === null}
          onClick={() => onChange(null)}
        >
          Alle
        </button>
      )}
      {teams.map((team) => (
        <button
          key={team.id}
          type="button"
          className="bw-pick"
          aria-pressed={value === team.id}
          aria-label={team.id === myTeamId ? `${team.shortName}, mein Team` : team.shortName}
          onClick={() => onChange(team.id)}
        >
          <TeamMark team={team} />
          {team.id === myTeamId && (
            <span className="bw-pick-star">
              <Icon name="star" size={16} isFilled />
            </span>
          )}
        </button>
      ))}
    </ScrollRow>
  );
}
