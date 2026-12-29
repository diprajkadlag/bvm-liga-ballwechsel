import { useState } from 'react';
import { Button } from '../../design/Button';
import { Chips } from '../../design/Choice';
import { Dialog } from '../../design/Dialog';
import { count } from '../../design/format';
import { Icon } from '../../design/Icon';
import type { CategoryFilter, Team } from '../../types/domain';
import { TeamGridPicker, TeamSelectorDropdown } from './TeamSelectorDropdown';

export type VenueFilter = 'all' | 'home' | 'away';
export type StatusFilter = 'all' | 'upcoming' | 'completed';

interface ScheduleFiltersProps {
  enableYouth: boolean;
  selectedCategory: CategoryFilter;
  selectedTeam: string;
  selectedVenue: VenueFilter;
  selectedStatus: StatusFilter;
  showVenueAndStatus: boolean;
  showTableButton: boolean;
  visibleTeams: Team[];
  allTeamsCount: number;
  seniorCount: number;
  youthCount: number;
  myTeamId: string | null;
  matchCount: number;
  onCategoryChange: (cat: CategoryFilter) => void;
  onTeamChange: (teamId: string) => void;
  onVenueChange: (venue: VenueFilter) => void;
  onStatusChange: (status: StatusFilter) => void;
  onReset: () => void;
  onOpenTable?: () => void;
}

/**
 * Compact filter bar that leaves the first match visible on a 393 x 851 phone
 * without scrolling. Shows the active filter state in plain German with one-tap
 * reset, opens a thumb-reachable Dialog sheet on phones, and exposes inline
 * controls on wide screens.
 */
export function ScheduleFilters({
  enableYouth,
  selectedCategory,
  selectedTeam,
  selectedVenue,
  selectedStatus,
  showVenueAndStatus,
  showTableButton,
  visibleTeams,
  allTeamsCount,
  seniorCount,
  youthCount,
  myTeamId,
  matchCount,
  onCategoryChange,
  onTeamChange,
  onVenueChange,
  onStatusChange,
  onReset,
  onOpenTable,
}: ScheduleFiltersProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const activeTeam =
    selectedTeam === 'all'
      ? undefined
      : visibleTeams.find((t) => t.id === selectedTeam);

  const activeFilterCount =
    (enableYouth && selectedCategory !== 'all' && !activeTeam ? 1 : 0) +
    (activeTeam ? 1 : 0) +
    (showVenueAndStatus && selectedVenue !== 'all' ? 1 : 0) +
    (showVenueAndStatus && selectedStatus !== 'all' ? 1 : 0);

  const isFiltered =
    (enableYouth && selectedCategory !== 'all') ||
    selectedTeam !== 'all' ||
    (showVenueAndStatus && selectedVenue !== 'all') ||
    (showVenueAndStatus && selectedStatus !== 'all');

  const summaryParts: string[] = [];
  if (activeTeam) {
    summaryParts.push(activeTeam.shortName);
  } else if (enableYouth && selectedCategory === 'senioren') {
    summaryParts.push('Senioren');
  } else if (enableYouth && selectedCategory === 'jugend') {
    summaryParts.push('Jugend');
  } else {
    summaryParts.push('Alle Teams');
  }

  if (showVenueAndStatus) {
    if (selectedVenue === 'home') summaryParts.push('nur Heimspiele');
    else if (selectedVenue === 'away') summaryParts.push('nur Auswärtsspiele');

    if (selectedStatus === 'upcoming') summaryParts.push('anstehend');
    else if (selectedStatus === 'completed') summaryParts.push('beendet');
  }
  summaryParts.push(count(matchCount, 'Spiel', 'Spiele'));
  const summaryText = summaryParts.join(', ');

  return (
    <div>
      {/* Mobile / tablet compact bar: Filter sheet button + Table button + readable state */}
      <div className="bw-sp-bar">
        <div className="bw-sp-bar-controls bw-sp-mobile-only">
          <button
            type="button"
            className={`bw-sp-filter-btn ${isFiltered ? 'is-active' : ''}`}
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={sheetOpen}
          >
            <Icon name="more" size={18} />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="bw-sp-filter-count">{activeFilterCount}</span>
            )}
          </button>

          {showTableButton && onOpenTable && (
            <button
              type="button"
              className="bw-sp-filter-btn"
              onClick={onOpenTable}
              aria-haspopup="dialog"
            >
              <span>{activeTeam ? `Tabelle ${activeTeam.shortName}` : 'Tabelle'}</span>
            </button>
          )}
        </div>

        <p
          className={`bw-sp-summary ${isFiltered ? 'is-filtered' : ''}`}
          aria-live="polite"
        >
          {summaryText}
        </p>

        {isFiltered && (
          <button
            type="button"
            className="bw-sp-clear"
            onClick={onReset}
            aria-label="Filter zurücksetzen"
          >
            <Icon name="close" size={16} />
            <span>Zurücksetzen</span>
          </button>
        )}
      </div>

      {/* Desktop inline filters (>= 64rem) */}
      <div className="bw-sp-inline-filters">
        {enableYouth && (
          <Chips
            label="Kategorie wählen"
            value={selectedCategory}
            onChange={onCategoryChange}
            options={[
              { value: 'all', label: 'Alle', count: allTeamsCount },
              { value: 'senioren', label: 'Senioren', count: seniorCount },
              { value: 'jugend', label: 'Jugend', count: youthCount },
            ]}
          />
        )}

        <TeamSelectorDropdown
          teams={visibleTeams}
          selectedCategory={selectedCategory}
          selectedTeam={selectedTeam}
          onChange={onTeamChange}
          className="bw-sp-inline-select"
        />

        {showVenueAndStatus && (
          <>
            <Chips
              label="Spielort filtern"
              value={selectedVenue}
              onChange={onVenueChange}
              options={[
                { value: 'all', label: 'Alle Orte' },
                { value: 'home', label: 'Heim' },
                { value: 'away', label: 'Auswärts' },
              ]}
            />
            <Chips
              label="Status filtern"
              value={selectedStatus}
              onChange={onStatusChange}
              options={[
                { value: 'all', label: 'Alle Spiele' },
                { value: 'upcoming', label: 'Anstehend' },
                { value: 'completed', label: 'Beendet' },
              ]}
            />
          </>
        )}
      </div>

      {/* Filter Dialog Sheet (phone & tablet) */}
      <Dialog
        isOpen={sheetOpen}
        title="Spielplan filtern"
        onClose={() => setSheetOpen(false)}
        footer={
          <>
            <Button kind="main" onClick={() => setSheetOpen(false)}>
              Anzeigen ({count(matchCount, 'Spiel', 'Spiele')})
            </Button>
            {isFiltered && (
              <Button
                onClick={() => {
                  onReset();
                  setSheetOpen(false);
                }}
              >
                Zurücksetzen
              </Button>
            )}
          </>
        }
      >
        {enableYouth && (
          <div className="bw-sp-sheet-group">
            <p className="bw-sp-sheet-title">Bereich</p>
            <div className="bw-sp-choice-wrap" role="group" aria-label="Kategorie wählen">
              {(
                [
                  { value: 'all', label: 'Alle', n: allTeamsCount },
                  { value: 'senioren', label: 'Senioren', n: seniorCount },
                  { value: 'jugend', label: 'Jugend', n: youthCount },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="bw-chip"
                  aria-pressed={selectedCategory === opt.value}
                  onClick={() => onCategoryChange(opt.value)}
                >
                  {opt.label}
                  <span className="bw-chip-count">{opt.n}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {showVenueAndStatus && (
          <>
            <div className="bw-sp-sheet-group">
              <p className="bw-sp-sheet-title">Spielort</p>
              <div className="bw-sp-choice-wrap" role="group" aria-label="Spielort filtern">
                {(
                  [
                    { value: 'all', label: 'Alle Orte' },
                    { value: 'home', label: 'Heim' },
                    { value: 'away', label: 'Auswärts' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="bw-chip"
                    aria-pressed={selectedVenue === opt.value}
                    onClick={() => onVenueChange(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bw-sp-sheet-group">
              <p className="bw-sp-sheet-title">Status</p>
              <div className="bw-sp-choice-wrap" role="group" aria-label="Status filtern">
                {(
                  [
                    { value: 'all', label: 'Alle Spiele' },
                    { value: 'upcoming', label: 'Anstehend' },
                    { value: 'completed', label: 'Beendet' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="bw-chip"
                    aria-pressed={selectedStatus === opt.value}
                    onClick={() => onStatusChange(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <div className="bw-sp-sheet-group">
          <p className="bw-sp-sheet-title">Mannschaft</p>
          <TeamGridPicker
            teams={visibleTeams}
            selectedCategory={selectedCategory}
            selectedTeam={selectedTeam}
            myTeamId={myTeamId}
            onChange={onTeamChange}
          />
        </div>
      </Dialog>
    </div>
  );
}
