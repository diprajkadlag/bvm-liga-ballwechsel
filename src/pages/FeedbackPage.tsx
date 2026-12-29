import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useCaptainAuth } from '../context/CaptainAuthContext';
import { useLeagueData } from '../context/LeagueDataContext';
import { Button } from '../design/Button';
import { Chips } from '../design/Choice';
import { SelectField } from '../design/Field';
import { Icon, type IconName } from '../design/Icon';
import '../design/report.css';
import { SectionHead } from '../design/SectionHead';
import { Empty, Note } from '../design/States';
import { formatGermanTimestamp } from '../domain/timezone';
import {
  formatOpenFeedbackForChat,
  readSavedAuthorName,
  submitFeedback,
  subscribeFeedback,
  syncPendingFeedbackToCloud,
  updateFeedbackStatus,
} from '../services/feedback/feedbackService';
import { sortTeamsCanonical } from '../types/domain';
import type {
  FeedbackCategory,
  FeedbackEntry,
  FeedbackSyncSource,
} from '../types/feedback';
import { copyText } from '../utils/shareLink';

type FilterMode =
  | 'all'
  | 'open'
  | 'done'
  | 'improvement'
  | 'bug'
  | 'suggestion'
  | 'praise';

const CATEGORY_LABEL: Record<FeedbackCategory, { label: string; short: string }> = {
  improvement: { label: 'Verbesserung', short: 'Verbesserung' },
  bug: { label: 'Fehler', short: 'Fehler' },
  suggestion: { label: 'Vorschlag', short: 'Vorschlag' },
  praise: { label: 'Lob', short: 'Lob' },
};

const AREA_OPTIONS = [
  'Allgemein',
  'Live',
  'Spielplan',
  'Spielbericht / PDF',
  'Punkte-Eingabe',
  'Teams',
  '1. BV Mülheim 1',
  '1. BV Mülheim 2',
  '1. BV Mülheim 3',
  '1. BV Mülheim 4',
  '1. BV Mülheim 5',
  '1. BV Mülheim 6',
  '1. BV Mülheim 7',
];

const SHORT_HELP: readonly { question: string; answer: string }[] = [
  {
    question: 'Wie finde ich mein nächstes Spiel?',
    answer:
      'Tippe unter „Teams“ auf deine Mannschaft und markiere sie oben rechts mit dem Stern „Mein Team“. Danach startet die App direkt mit deinem nächsten Spiel, der Halle und dem Routenlink.',
  },
  {
    question: 'Was bedeuten die Flugkurven?',
    answer:
      'Heim steht links, Gast rechts, das Netz in der Mitte. Die Kurve startet bei dem Team, das gewonnen hat: Je deutlicher der Sieg, desto tiefer landet der Ball im gegnerischen Feld. Ein Unentschieden hängt an der Netzkante, kommende Spiele sind gepunktet.',
  },
  {
    question: 'Wo sehe ich aktuelle Live-Ergebnisse?',
    answer:
      'Im Bereich „Live“ stehen alle Begegnungen des heutigen Spieltags. Laufende Spiele erkennst du an der gelben Markierung „Live“ und den aktiven Feldern darunter. Über die Datumsleiste oben blätterst du zu anderen Spieltagen.',
  },
  {
    question: 'Wie trage ich als Kapitän ein Ergebnis ein?',
    answer:
      'Tippe auf „Kapitän“ (oben rechts oder unten in der Leiste) und gib die Team-PIN ein. Öffne dann deine Begegnung: Über „Aufstellung“ trägst du alle Spiele ein, und ein Tipp auf ein einzelnes Spiel öffnet die Punkte-Eingabe.',
  },
  {
    question: 'Wie erstelle und unterschreibe ich den Spielbericht als PDF?',
    answer:
      'Als Besucher lädst du das PDF in der Begegnung direkt über „Als PDF“ herunter. Im Kapitän-Modus öffnet derselbe Knopf den Spielbericht: Angaben prüfen, beide Mannschaftsführer nacheinander auf diesem Handy unterschreiben lassen und das fertige PDF speichern oder teilen.',
  },
  {
    question: 'Kann die Gastmannschaft ihre Aufstellung selbst eintragen?',
    answer:
      'Ja. Im Kapitän-Modus öffnest du in der Begegnung „Gegner-Link“ und teilst den Link mit dem gegnerischen Kapitän. Damit lassen sich nur die gegnerischen Spielernamen eintragen, keine Ergebnisse.',
  },
  {
    question: 'Funktioniert die App auch ohne Empfang in der Halle?',
    answer:
      'Ja. Nach dem ersten Öffnen bleiben Spielplan, Tabellen und Meldelisten auf deinem Gerät gespeichert. Tippe auf „App installieren“ (oder auf dem iPhone in Safari auf Teilen und dann „Zum Home-Bildschirm“), damit sie wie eine eigene App startet.',
  },
];

const COOLDOWN_MS = 5000;

/** The visitor gets plain words, the technical reason goes to the console. */
function logReason(reason?: string) {
  if (reason) console.warn('[feedback] Nicht gesendet:', reason);
}

function syncMeta(source: FeedbackSyncSource): { icon: IconName; label: string } {
  if (source === 'live') return { icon: 'connected', label: 'Live für alle' };
  if (source === 'rules_needed') return { icon: 'offline', label: 'Nicht verbunden' };
  if (source === 'offline') return { icon: 'offline', label: 'Offline gespeichert' };
  return { icon: 'device', label: 'Lokal' };
}

export function FeedbackPage({ visit }: { visit?: string } = {}) {
  const { isUnlocked } = useCaptainAuth();
  const { teams, adapterMode } = useLeagueData();
  const isCloudMode = adapterMode === 'firebase';

  const authorInputRef = useRef<HTMLInputElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const wasOpenRef = useRef(false);

  const [entries, setEntries] = useState<FeedbackEntry[]>([]);
  const [syncSource, setSyncSource] = useState<FeedbackSyncSource>('local');
  const [unsyncedIds, setUnsyncedIds] = useState<Set<string>>(() => new Set());
  const [retryingSync, setRetryingSync] = useState(false);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [openHelp, setOpenHelp] = useState<Set<number>>(() => new Set([0]));

  const [authorName, setAuthorName] = useState<string>(readSavedAuthorName);
  const [category, setCategory] = useState<FeedbackCategory>('improvement');
  const [area, setArea] = useState<string>('Allgemein');
  const [message, setMessage] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [formNotice, setFormNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [copiedChat, setCopiedChat] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeFeedback((nextEntries, nextSource, meta) => {
      setEntries(nextEntries);
      setSyncSource(nextSource);
      if (meta) {
        setUnsyncedIds(new Set(meta.unsyncedIds));
        logReason(meta.lastError);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = true;
    if (!window.location.hash.includes('section=dokumentation')) return undefined;
    const timer = window.setTimeout(() => {
      if (!wasOpen && window.scrollY > 0) return;
      document
        .getElementById('hilfe')
        ?.scrollIntoView?.({ behavior: 'auto', block: 'start' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [visit]);

  const handleManualSync = async () => {
    setRetryingSync(true);
    const res = await syncPendingFeedbackToCloud();
    setRetryingSync(false);
    setSyncSource(res.source);
    setUnsyncedIds(new Set(res.unsyncedIds));
    logReason(res.lastError);
    if (res.failedCount === 0 && res.syncedCount > 0) {
      setFormNotice({
        type: 'ok',
        text: `${res.syncedCount === 1 ? '1 Eintrag' : `${res.syncedCount} Einträge`} gesendet.`,
      });
    } else if (res.failedCount > 0) {
      setFormNotice({
        type: 'err',
        text: 'Senden nicht möglich. Bitte Internet oder Werbeblocker prüfen und noch einmal versuchen.',
      });
    }
  };

  const areaOptions = useMemo(() => {
    if (teams.length === 0) return AREA_OPTIONS;
    const base = [
      'Allgemein',
      'Live',
      'Spielplan',
      'Spielbericht / PDF',
      'Punkte-Eingabe',
      'Teams',
    ];
    const teamLabels = sortTeamsCanonical(teams).map((t) => t.name);
    return [...base, ...teamLabels];
  }, [teams]);

  const publicEntries = useMemo(
    () => entries.filter((e) => e.status !== 'archived'),
    [entries],
  );

  const openCount = useMemo(
    () => publicEntries.filter((e) => e.status === 'open').length,
    [publicEntries],
  );

  const doneCount = useMemo(
    () => publicEntries.filter((e) => e.status === 'done').length,
    [publicEntries],
  );

  const filteredEntries = useMemo(() => {
    return publicEntries.filter((e) => {
      if (filter === 'all') return true;
      if (filter === 'open') return e.status === 'open';
      if (filter === 'done') return e.status === 'done';
      return e.category === filter;
    });
  }, [publicEntries, filter]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormNotice(null);

    const now = Date.now();
    if (now < cooldownUntil) {
      setFormNotice({
        type: 'err',
        text: 'Bitte kurz warten, bevor du einen weiteren Eintrag absendest.',
      });
      return;
    }

    if (!authorName.trim()) {
      setFormNotice({ type: 'err', text: 'Bitte deinen Namen eingeben.' });
      authorInputRef.current?.focus();
      return;
    }
    if (message.trim().length < 3) {
      setFormNotice({
        type: 'err',
        text: 'Bitte schreibe mindestens 3 Zeichen Feedback.',
      });
      messageInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    const result = await submitFeedback({
      authorName,
      category,
      area,
      message,
    });
    setSubmitting(false);

    if (!result.ok || !result.entry) {
      setFormNotice({
        type: 'err',
        text: result.error ?? 'Feedback konnte nicht gespeichert werden.',
      });
      return;
    }

    // Optimistically reflect right away (especially in Local Mode without snapshot)
    setEntries((prev) =>
      prev.some((x) => x.id === result.entry!.id)
        ? prev
        : [result.entry!, ...prev],
    );
    if (result.source) {
      setSyncSource(result.source);
    }
    if (result.source === 'live') {
      setUnsyncedIds((prev) => {
        const next = new Set(prev);
        next.delete(result.entry!.id);
        return next;
      });
    } else if (isCloudMode) {
      setUnsyncedIds((prev) => new Set(prev).add(result.entry!.id));
      logReason(result.syncError);
    }
    setMessage('');
    setCooldownUntil(Date.now() + COOLDOWN_MS);
    setFormNotice({
      type: isCloudMode && result.source !== 'live' ? 'err' : 'ok',
      text:
        result.source === 'live'
          ? 'Vielen Dank! Dein Feedback ist jetzt für alle sichtbar.'
          : result.source === 'rules_needed'
            ? 'Nur auf diesem Gerät gespeichert. Die Feedback-Seite nimmt gerade keine Einträge an.'
            : isCloudMode
              ? 'Nur auf diesem Gerät gespeichert. Bitte Internet oder Werbeblocker prüfen und dann „Jetzt senden“ antippen.'
              : 'Vielen Dank! Dein Feedback wurde auf diesem Gerät gespeichert.',
    });
  };

  const handleStatusToggle = async (
    entry: FeedbackEntry,
    nextStatus: 'open' | 'done' | 'archived',
  ) => {
    const res = await updateFeedbackStatus(entry, nextStatus);
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? res.entry : e)));
    setSyncSource(res.source);
  };

  const handleCopyForChat = async () => {
    const md = formatOpenFeedbackForChat(publicEntries);
    const copied = await copyText(md, 'Offenes Feedback kopieren:');
    if (!copied) return;
    setCopiedChat(true);
    window.setTimeout(() => setCopiedChat(false), 2200);
  };

  const toggleHelp = (index: number) => {
    setOpenHelp((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const sync = syncMeta(syncSource);

  return (
    <div className="pt-6 md:pt-10">
      <header className="bw-fb-head">
        <div>
          <h1 className="bw-display">Feedback</h1>
          <p className="mt-3 max-w-[34rem] text-ink-soft">
            Fehler, Ideen oder Wünsche zur App teilen.
          </p>
        </div>
        <span
          className={`bw-fb-status ${syncSource === 'live' ? 'is-live' : ''}`}
        >
          <Icon name={sync.icon} size={18} />
          <span>{sync.label}</span>
        </span>
      </header>

      <div className="bw-fb-layout">
        <div className="bw-fb-main">
          <section
            aria-labelledby="feedback-form-heading"
            className="doc-print-hide"
          >
            <SectionHead
              id="feedback-form-heading"
              title="Feedback schreiben"
            />

            <form
              noValidate
              onSubmit={(e) => void handleSubmit(e)}
              className="bw-fb-form"
            >
              {syncSource === 'rules_needed' && (
                <Note tone="warning">
                  Die Feedback-Seite nimmt gerade keine Einträge an. Neue
                  Einträge bleiben so lange auf diesem Gerät.
                  {isUnlocked &&
                    ' Für den Betreiber: Bitte die Schreibrechte der Datenbank prüfen.'}
                </Note>
              )}

              <div className="bw-field">
                <span className="bw-label" id="feedback-category-label">
                  Kategorie
                </span>
                <div
                  className="bw-fb-cats"
                  role="group"
                  aria-labelledby="feedback-category-label"
                >
                  {(
                    ['improvement', 'bug', 'suggestion', 'praise'] as const
                  ).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className="bw-chip"
                      aria-pressed={category === key}
                      onClick={() => setCategory(key)}
                    >
                      {CATEGORY_LABEL[key].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bw-fb-row">
                <div className="bw-field">
                  <label htmlFor="feedback-author" className="bw-label">
                    Dein Name *
                  </label>
                  <input
                    ref={authorInputRef}
                    id="feedback-author"
                    type="text"
                    maxLength={60}
                    aria-required="true"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="z. B. Lukas oder Max (M7)"
                    className="bw-input"
                  />
                </div>

                <SelectField
                  id="feedback-area"
                  label="Bereich / Team (optional)"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                >
                  {areaOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </SelectField>
              </div>

              <div className="bw-field">
                <div className="bw-report-field-bar">
                  <label htmlFor="feedback-message" className="bw-label">
                    Was können wir verbessern? *
                  </label>
                  <span className="bw-small">{message.length}/1200</span>
                </div>
                <textarea
                  ref={messageInputRef}
                  id="feedback-message"
                  rows={4}
                  maxLength={1200}
                  aria-required="true"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Beschreibe kurz den Fehler, die Idee oder was dir aufgefallen ist …"
                  className="bw-input bw-textarea"
                />
              </div>

              <div className="bw-fb-submit">
                <p className="bw-small">
                  Hinweis: Einträge sind öffentlich für alle sichtbar, die den
                  Link nutzen.
                </p>
                <Button type="submit" kind="main" disabled={submitting}>
                  {submitting ? 'Sende …' : 'Feedback absenden'}
                </Button>
              </div>

              {formNotice && (
                <Note
                  tone={formNotice.type === 'ok' ? 'good' : 'bad'}
                  isStatus
                >
                  {formNotice.text}
                </Note>
              )}
            </form>
          </section>

          <section
            aria-labelledby="feedback-board-heading"
            className="doc-print-hide"
          >
            <SectionHead
              id="feedback-board-heading"
              title="Bisheriges Feedback"
              lead={
                <span className="bw-fb-counts">
                  <span>
                    <strong>{openCount}</strong> Offen
                  </span>
                  <span>
                    <strong>{doneCount}</strong> Erledigt
                  </span>
                </span>
              }
              action={
                isUnlocked && (
                  <Button
                    icon={copiedChat ? 'check' : 'copy'}
                    onClick={() => void handleCopyForChat()}
                  >
                    {copiedChat ? 'Kopiert' : 'Offenes Feedback kopieren'}
                  </Button>
                )
              }
            />

            <Chips
              label="Feedback filtern"
              className="bw-fb-filters"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'Alle', count: publicEntries.length },
                { value: 'open', label: 'Offen', count: openCount },
                { value: 'improvement', label: 'Verbesserung' },
                { value: 'bug', label: 'Fehler' },
                { value: 'suggestion', label: 'Vorschlag' },
                { value: 'praise', label: 'Lob' },
                { value: 'done', label: 'Erledigt', count: doneCount },
              ]}
            />

            {isCloudMode && unsyncedIds.size > 0 && (
              <div className="mt-4">
                <Note tone="warning" isStatus>
                  <div className="space-y-3">
                    <p>
                      <strong>
                        {unsyncedIds.size}{' '}
                        {unsyncedIds.size === 1
                          ? 'Eintrag ist'
                          : 'Einträge sind'}{' '}
                        noch nur lokal auf diesem Gerät gespeichert
                      </strong>{' '}
                      (noch nicht auf anderen Geräten sichtbar).
                    </p>
                    <Button
                      kind="main"
                      disabled={retryingSync}
                      onClick={() => void handleManualSync()}
                    >
                      {retryingSync ? 'Sende …' : 'Jetzt senden'}
                    </Button>
                  </div>
                </Note>
              </div>
            )}

            {filteredEntries.length === 0 ? (
              <div className="mt-8">
                <Empty
                  title={
                    publicEntries.length === 0
                      ? 'Noch kein Feedback vorhanden'
                      : 'Keine Einträge in diesem Filter'
                  }
                >
                  {publicEntries.length === 0
                    ? 'Schreibe oben die erste Idee oder Fehlermeldung.'
                    : 'Wähle oben einen anderen Filter.'}
                </Empty>
              </div>
            ) : (
              <div className="bw-fb-list">
                {filteredEntries.map((entry) => {
                  const meta = CATEGORY_LABEL[entry.category];
                  const isDone = entry.status === 'done';

                  return (
                    <article
                      key={entry.id}
                      data-category={entry.category}
                      className={`bw-fb-item ${isDone ? 'is-done' : ''}`}
                    >
                      <div className="bw-fb-item-top">
                        <div className="bw-fb-tags">
                          <span className="bw-fb-cat">{meta.short}</span>
                          {entry.area && entry.area !== 'Allgemein' && (
                            <span className="bw-fb-tag">{entry.area}</span>
                          )}
                          {isDone && (
                            <span className="bw-fb-tag">Erledigt</span>
                          )}
                          {isCloudMode && unsyncedIds.has(entry.id) && (
                            <span className="bw-fb-tag">Nur lokal</span>
                          )}
                        </div>
                        <span>{formatGermanTimestamp(entry.createdAt)}</span>
                      </div>

                      <p className="bw-fb-message">{entry.message}</p>

                      <div className="bw-fb-item-foot">
                        <span className="bw-fb-author">{entry.authorName}</span>

                        {isUnlocked && (
                          <div className="bw-fb-mod">
                            <Button
                              kind="plain"
                              icon={isDone ? undefined : 'check'}
                              onClick={() =>
                                void handleStatusToggle(
                                  entry,
                                  isDone ? 'open' : 'done',
                                )
                              }
                            >
                              {isDone ? 'Wieder öffnen' : 'Erledigt'}
                            </Button>
                            <Button
                              kind="quiet"
                              onClick={() =>
                                void handleStatusToggle(entry, 'archived')
                              }
                            >
                              Archivieren
                            </Button>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside
          id="hilfe"
          aria-labelledby="feedback-help-heading"
          className="bw-faq"
        >
          <SectionHead
            id="feedback-help-heading"
            title="Häufige Fragen"
            lead="Kurz erklärt, wie Spielplan, Flugkurven und Spielbericht funktionieren."
          />
          <div className="bw-faq-list">
            {SHORT_HELP.map((item, index) => {
              const isOpen = openHelp.has(index);
              const panelId = `bw-faq-panel-${index}`;
              return (
                <div key={item.question} className="bw-faq-item">
                  <button
                    type="button"
                    className="bw-faq-btn"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleHelp(index)}
                  >
                    <span>{item.question}</span>
                    <Icon name="down" size={18} />
                  </button>
                  {isOpen && (
                    <p id={panelId} className="bw-faq-answer">
                      {item.answer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
