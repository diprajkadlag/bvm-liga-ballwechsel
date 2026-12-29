import { useMemo } from 'react';
import { glueNumber } from '../../design/format';
import { Icon } from '../../design/Icon';
import { TeamMark } from '../../design/TeamMark';
import {
  sortTeamsCanonical,
  type CategoryFilter,
  type Team,
} from '../../types/domain';
import { useTeamMenu } from './useTeamMenu';

interface TeamSelectorDropdownProps {
  teams: Team[];
  selectedCategory: CategoryFilter;
  selectedTeam: string;
  onChange: (teamId: string) => void;
  className?: string;
}

/**
 * Accessible team menu for the desktop inline filter bar. Supports arrow keys,
 * Home/End and Escape via `useTeamMenu`, returns focus to the button, and
 * never cuts team names.
 */
export function TeamSelectorDropdown({
  teams,
  selectedCategory,
  selectedTeam,
  onChange,
  className = '',
}: TeamSelectorDropdownProps) {
  const { open, setOpen, close, rootRef, buttonRef } = useTeamMenu();
  const ordered = useMemo(() => sortTeamsCanonical(teams), [teams]);
  const seniors = useMemo(
    () => ordered.filter((t) => t.category === 'senioren'),
    [ordered],
  );
  const youth = useMemo(
    () => ordered.filter((t) => t.category === 'jugend'),
    [ordered],
  );
  const showGroups =
    selectedCategory === 'all' && seniors.length > 0 && youth.length > 0;
  const activeTeam =
    selectedTeam === 'all'
      ? undefined
      : ordered.find((t) => t.id === selectedTeam);

  const allLabel =
    selectedCategory === 'senioren'
      ? 'Alle Senioren'
      : selectedCategory === 'jugend'
        ? 'Alle Jugend'
        : 'Alle Mannschaften';

  const handleSelect = (id: string) => {
    onChange(id);
    close();
  };

  const renderOption = (team: Team) => {
    const isSelected = selectedTeam === team.id;
    return (
      <button
        key={team.id}
        type="button"
        role="option"
        aria-selected={isSelected}
        className="bw-sp-menu-opt"
        onClick={() => handleSelect(team.id)}
      >
        <TeamMark team={team} />
        <span className="min-w-0 flex-1">
          <span className="bw-sp-menu-name block font-semibold">
            {glueNumber(team.name)}
          </span>
          <span className="bw-sp-menu-sub block">
            {glueNumber(team.division)}
          </span>
        </span>
        {isSelected && <Icon name="check" size={16} />}
      </button>
    );
  };

  return (
    <div ref={rootRef} className={`bw-sp-menu ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={
          activeTeam
            ? `Mannschaft filtern: ${activeTeam.name}`
            : 'Mannschaft filtern'
        }
        className={`bw-sp-menu-trigger ${activeTeam ? 'is-selected' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        {activeTeam && <TeamMark team={activeTeam} />}
        <span className="bw-sp-menu-trigger-label">
          {activeTeam ? glueNumber(activeTeam.shortName) : allLabel}
        </span>
        <Icon name="down" size={18} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Mannschaft auswählen"
          className="bw-sp-menu-list"
        >
          <button
            type="button"
            role="option"
            aria-selected={selectedTeam === 'all'}
            className="bw-sp-menu-opt"
            onClick={() => handleSelect('all')}
          >
            <span className="bw-mark bw-sp-mark-all" aria-hidden="true">
              Alle
            </span>
            <span className="bw-sp-menu-name min-w-0 flex-1 font-semibold">
              {allLabel}
            </span>
            {selectedTeam === 'all' && <Icon name="check" size={16} />}
          </button>

          {showGroups ? (
            <>
              <p className="bw-sp-menu-group" role="presentation">
                Senioren
              </p>
              {seniors.map(renderOption)}
              <p className="bw-sp-menu-group" role="presentation">
                Jugend
              </p>
              {youth.map(renderOption)}
            </>
          ) : (
            ordered.map(renderOption)
          )}
        </div>
      )}
    </div>
  );
}

interface TeamGridPickerProps {
  teams: Team[];
  selectedCategory: CategoryFilter;
  selectedTeam: string;
  myTeamId?: string | null;
  onChange: (teamId: string) => void;
}

/**
 * Touch-friendly team grid with TeamMark plates, used inside the Filter sheet.
 */
export function TeamGridPicker({
  teams,
  selectedCategory,
  selectedTeam,
  myTeamId,
  onChange,
}: TeamGridPickerProps) {
  const ordered = useMemo(() => sortTeamsCanonical(teams), [teams]);
  const allLabel =
    selectedCategory === 'senioren'
      ? 'Alle Senioren'
      : selectedCategory === 'jugend'
        ? 'Alle Jugend'
        : 'Alle Teams';

  return (
    <div className="bw-sp-team-grid" role="group" aria-label="Mannschaft wählen">
      <button
        type="button"
        className="bw-sp-team-opt"
        aria-pressed={selectedTeam === 'all'}
        onClick={() => onChange('all')}
      >
        <span className="bw-mark bw-sp-mark-all" aria-hidden="true">
          Alle
        </span>
        <span className="bw-sp-team-opt-name min-w-0 font-semibold">
          {selectedCategory === 'all' ? 'Alle' : allLabel.replace('Alle ', '')}
        </span>
      </button>

      {ordered.map((team) => (
        <button
          key={team.id}
          type="button"
          className="bw-sp-team-opt"
          aria-pressed={selectedTeam === team.id}
          aria-label={`${team.shortName}, ${team.division}`}
          onClick={() => onChange(team.id)}
        >
          <TeamMark team={team} />
          <span className="bw-sp-team-opt-name min-w-0 font-semibold">
            {glueNumber(team.shortName)}
            {team.id === myTeamId ? ' ★' : ''}
          </span>
        </button>
      ))}
    </div>
  );
}
