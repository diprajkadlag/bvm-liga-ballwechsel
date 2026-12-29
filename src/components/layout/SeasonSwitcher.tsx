import { useLeagueData } from '../../context/LeagueDataContext';
import { Icon } from '../../design/Icon';

/** Changes the season for the whole app. Old seasons are an archive. */
export function SeasonSwitcher() {
  const { seasons, seasonId, selectSeason } = useLeagueData();
  if (seasons.length <= 1) return null;
  return (
    <span className="bw-season">
      <select
        aria-label="Saison wählen"
        value={seasonId}
        onChange={(event) => selectSeason(event.target.value)}
      >
        {seasons.map((season) => (
          <option key={season.id} value={season.id}>
            {season.shortLabel}
            {season.status === 'archived' ? ' (Archiv)' : ''}
          </option>
        ))}
      </select>
      <Icon name="down" size={16} />
    </span>
  );
}
