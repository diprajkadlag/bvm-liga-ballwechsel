import { useState } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { ButtonLink } from '../../design/Button';
import { Chips } from '../../design/Choice';
import { count, dayShort, dayToIso } from '../../design/format';
import { Icon } from '../../design/Icon';
import { MatchCard } from '../../design/MatchCard';
import { MatchRow, MatchRows } from '../../design/MatchRow';
import {
  describeTie,
  isRunning,
  venueOf,
  type MatchState,
  type MatchView,
} from '../../design/matchView';
import { formatFullDateHeading } from '../../domain/liveDateStrip';
import type { Tie } from '../../types/domain';
import { LiveMatch } from './LiveMatch';

/** The most important group comes first. */
const GROUPS: readonly { title: string; states: readonly MatchState[] }[] = [
  { title: 'Läuft gerade', states: ['live'] },
  { title: 'Kommt noch', states: ['upcoming', 'postponed'] },
  { title: 'Beendet', states: ['win', 'draw', 'loss'] },
  { title: 'Noch ohne Ergebnis', states: ['begun', 'open', 'missing'] },
  { title: 'Abgesagt', states: ['cancelled'] },
];
/** Up to three matches get a large court each. More matches are lines. */
const LARGE = 3;

interface MatchDayProps {
  /** YYYY-MM-DD */
  dateKey: string;
  isToday: boolean;
  /** All matches of this day, my team first. */
  ties: readonly Tie[];
  now: Date;
}

/**
 * One match day of the club. Live matches are always large. Other matches are
 * large only when there are few of them, so a full day stays one short list.
 */
export function MatchDay({ dateKey, isToday, ties, now }: MatchDayProps) {
  const { myTeam, teamsById, venuesById, withSeasonParam } = useLeagueData();
  const [scope, setScope] = useState<'mine' | 'all'>('mine');

  const all = ties.map((tie) => describeTie(tie, teamsById.get(tie.teamId), now.getTime()));
  const mine = myTeam ? all.filter((view) => view.tie.teamId === myTeam.id) : [];
  const canFilter = myTeam !== undefined && mine.length > 0 && mine.length < all.length;
  const views = canFilter && scope === 'mine' ? mine : all;
  const groups = GROUPS.map((group) => ({
    ...group,
    views: views.filter((view) => group.states.includes(view.state)),
  })).filter((group) => group.views.length > 0);
  const [first] = groups;
  const isLive = first?.states.includes('live') ?? false;
  const large = first && (isLive || first.views.length <= LARGE) ? first : undefined;
  const lines = groups.filter((group) => group !== large);

  const activeDayTies = ties.filter((tie) => tie.status !== 'cancelled');
  const liveCount = activeDayTies.filter((tie) => isRunning(tie, now.getTime())).length;
  const openTodayCount = activeDayTies.filter(
    (tie) => tie.status !== 'completed',
  ).length;
  const finishedTodayCount = activeDayTies.length - openTodayCount;

  const todayTitle =
    liveCount > 0
      ? 'Live-Spieltag'
      : openTodayCount > 0
        ? 'Heutiger Spieltag'
        : 'Ergebnisse von heute';
  const todaySummary =
    liveCount > 0
      ? [
          `${liveCount} aktive ${liveCount === 1 ? 'Begegnung' : 'Begegnungen'} heute`,
          openTodayCount > liveCount ? `${openTodayCount - liveCount} weitere` : null,
          finishedTodayCount > 0 ? `${finishedTodayCount} beendet` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : openTodayCount > 0
        ? [
            `${openTodayCount} ${openTodayCount === 1 ? 'Begegnung' : 'Begegnungen'} heute`,
            finishedTodayCount > 0 ? `${finishedTodayCount} beendet` : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : `${finishedTodayCount} ${finishedTodayCount === 1 ? 'Begegnung' : 'Begegnungen'} beendet`;

  return (
    <>
      <header className="pt-6 md:pt-10">
        {isToday ? (
          <>
            <h1 className="bw-display">{todayTitle}</h1>
            <p className="bw-lead mt-2 font-normal">{todaySummary}</p>
          </>
        ) : (
          <>
            <h1 className="bw-display">
              <span aria-hidden="true">{dayShort(dayToIso(dateKey))}</span>
              <span className="sr-only">{formatFullDateHeading(dateKey)}</span>
            </h1>
            <p className="bw-lead mt-2 font-normal">{daySentence(all, false)}</p>
          </>
        )}
      </header>

      {canFilter && (
        <Chips
          className="mt-4"
          label="Spieltag filtern"
          value={scope}
          onChange={setScope}
          options={[
            {
              value: 'mine',
              label: (
                <>
                  <Icon name="star" size={18} isFilled />
                  Nur {myTeam.shortName}
                </>
              ),
            },
            { value: 'all', label: 'Alle', count: all.length },
          ]}
        />
      )}

      {large && (
        <section className="mt-8">
          {groups.length > 1 && <h2 className="bw-title mb-5">{large.title}</h2>}
          <div className={isLive ? 'bw-livematches' : 'bw-matches'}>
            {large.views.map((view) =>
              isLive ? (
                <Live key={view.tie.id} view={view} />
              ) : (
                <Card key={view.tie.id} view={view} />
              ),
            )}
          </div>
        </section>
      )}

      {lines.length > 0 && (
        <div className={`bw-daylines ${large ? 'bw-section' : 'mt-8'}`}>
          {lines.map((group) => (
            <section key={group.title}>
              {groups.length > 1 && (
                <h2 className="bw-title mb-3">
                  {group.title} <span className="font-light">{group.views.length}</span>
                </h2>
              )}
              <MatchRows hasNet={!group.states.includes('cancelled')}>
                {group.views.map((view) => (
                  <MatchRow
                    key={view.tie.id}
                    view={view}
                    team={teamsById.get(view.tie.teamId)}
                    venue={venueOf(view.tie, venuesById)}
                    to={withSeasonParam(`/match/${view.tie.id}`)}
                  />
                ))}
              </MatchRows>
            </section>
          ))}
        </div>
      )}

      <p className="mt-10">
        <ButtonLink kind="quiet" to={withSeasonParam('/spielplan')}>
          Zum ganzen Spielplan
        </ButtonLink>
      </p>
    </>
  );
}

function Live({ view }: { view: MatchView }) {
  const { teamsById, venuesById } = useLeagueData();
  return (
    <LiveMatch
      view={view}
      team={teamsById.get(view.tie.teamId)}
      venue={venueOf(view.tie, venuesById)}
    />
  );
}

function Card({ view }: { view: MatchView }) {
  const { teamsById, venuesById, withSeasonParam } = useLeagueData();
  return (
    <MatchCard
      view={view}
      team={teamsById.get(view.tie.teamId)}
      venue={venueOf(view.tie, venuesById)}
      to={withSeasonParam(`/match/${view.tie.id}`)}
    />
  );
}

/** "Heute 11 Spiele: 2 laufen, 8 beendet, 1 abgesagt" or "9 Ergebnisse: 4 Siege, ..." */
function daySentence(views: readonly MatchView[], isToday: boolean): string {
  const number = (...states: MatchState[]) =>
    views.filter((view) => states.includes(view.state)).length;
  const live = number('live');
  const coming = number('upcoming', 'postponed');
  const begun = number('begun');
  const missing = number('open', 'missing');
  const cancelled = number('cancelled');
  const [wins, draws, losses] = [number('win'), number('draw'), number('loss')];
  const played = wins + draws + losses;
  const isOver = played > 0 && live + coming + begun === 0;
  const details = (
    isOver
      ? [
          wins > 0 && count(wins, 'Sieg', 'Siege'),
          draws > 0 && `${draws} Unentschieden`,
          losses > 0 && count(losses, 'Niederlage', 'Niederlagen'),
        ]
      : [
          live > 0 && `${live} ${live === 1 ? 'läuft' : 'laufen'}`,
          coming > 0 &&
            coming < views.length &&
            `${coming} ${coming === 1 ? 'kommt' : 'kommen'} noch`,
          played > 0 && `${played} beendet`,
          begun + missing > 0 && `${begun + missing} ohne Ergebnis`,
          cancelled > 0 && `${cancelled} abgesagt`,
        ]
  ).filter((detail) => detail !== false);
  const total = isOver
    ? count(played, 'Ergebnis', 'Ergebnisse')
    : count(views.length, 'Spiel', 'Spiele');
  // A number stays on the line of its word
  return `${isToday ? 'Heute ' : ''}${total}${
    details.length > 0 ? `: ${details.map((text) => text.replace(' ', '\u00a0')).join(', ')}` : ''
  }`;
}
