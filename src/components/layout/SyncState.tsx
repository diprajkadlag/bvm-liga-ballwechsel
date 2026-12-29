import { useLeagueData } from '../../context/LeagueDataContext';
import { Icon, type IconName } from '../../design/Icon';
import { count } from '../../design/format';

interface SyncStateProps {
  /** Top of the page: show it only when something happened to an entry. */
  onlyNews?: boolean;
}

/** Says where the entries of a captain are: on this phone, on the way, online. */
export function SyncState({ onlyNews = false }: SyncStateProps) {
  const { adapterMode, syncStatus, pendingCount } = useLeagueData();
  let icon: IconName = adapterMode === 'firebase' ? 'connected' : 'device';
  let text =
    adapterMode === 'firebase'
      ? 'Verbunden, Eingaben sehen alle'
      : 'Eingaben bleiben auf diesem Gerät';
  let isImportant = false;

  if (syncStatus === 'offline_queued') {
    icon = 'offline';
    text =
      pendingCount > 0
        ? `Offline, ${count(pendingCount, 'Eingabe wartet', 'Eingaben warten')}`
        : 'Offline, Eingaben warten';
    isImportant = true;
  } else if (syncStatus === 'sync_error') {
    icon = 'warning';
    text = 'Abgleich hat nicht geklappt';
    isImportant = true;
  } else if (syncStatus === 'synced_live') {
    icon = 'connected';
    text = 'Live abgeglichen';
  } else if (syncStatus === 'saved_local') {
    icon = 'check';
    text = 'Auf diesem Gerät gespeichert';
  }

  return (
    <span className={`bw-sync ${isImportant ? 'is-important' : ''}`} role="status">
      {!(onlyNews && syncStatus === 'idle') && (
        <>
          <Icon name={icon} size={16} />
          <span>{text}</span>
        </>
      )}
    </span>
  );
}
