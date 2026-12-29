import { Link } from 'react-router-dom';
import { useLeagueData } from '../context/LeagueDataContext';
import { Icon } from '../design/Icon';
import '../design/report.css';

export function DatenschutzPage() {
  const { adapterMode, clubConfig, withSeasonParam } = useLeagueData();

  return (
    <div className="bw-legal-wrap">
      <Link to={withSeasonParam('/live')} className="bw-legal-back">
        <Icon name="left" size={20} />
        <span>Zurück zu Live</span>
      </Link>

      <article className="bw-sheet">
        <header className="bw-sheet-head">
          <h1 className="bw-sheet-title">Datenschutzerklärung</h1>
          <p className="bw-sheet-lead">
            Informationen zur Verarbeitung personenbezogener Daten gemäß DSGVO —
            Vorlage
          </p>
        </header>

        <section
          className="bw-sheet-body"
          aria-label="Hinweise zum Datenschutz"
        >
          <div className="bw-sheet-block">
            <h2>1. Verantwortliche Stelle</h2>
            <p>
              [Vereinsname / Betreiber], [Adresse], E-Mail:{' '}
              [datenschutz@beispiel-verein.de].
            </p>
          </div>

          <div className="bw-sheet-block">
            <h2>2. Hosting über GitHub Pages</h2>
            <p>
              Diese Anwendung wird als statische Website über GitHub Pages
              (GitHub Inc., USA) bereitgestellt. Beim Aufruf können technisch
              notwendige Verbindungsdaten (z. B. IP-Adresse, Zeitpunkt,
              Browsertyp) in Server-Logs verarbeitet werden.
            </p>
          </div>

          <div className="bw-sheet-block">
            <h2>3. Cookies, Tracking &amp; lokaler Speicher (localStorage)</h2>
            <p>
              BVM Liga setzt <strong>keine Werbe- oder Analyse-Cookies</strong>{' '}
              ein. Im lokalen Speicher Ihres Browsers (
              <code className="bw-sheet-code">localStorage</code> /{' '}
              <code className="bw-sheet-code">sessionStorage</code> /
              Zwischenspeicher)
              liegen nur Daten, die die App für ihre Funktionen braucht:
              Einstellungen (Design, Farben, „Mein Team“), Seiten und
              Spieldaten für die Nutzung ohne Internet, die Anmeldung und die
              Eingaben im Kapitän-Modus (Ergebnisse, geplante Aufstellungen,
              Gegner-Links), eine Aufstellung aus dem Gegner-Link, Bemerkungen
              und Unterschriften zum Spielbericht sowie Name und Einträge aus
              dem Feedback-Bereich.
            </p>
          </div>

          <div className="bw-sheet-block">
            <h2>4. Anzeige von Spielernamen &amp; Meldelisten-Daten</h2>
            <p>
              Aktuelle Namensanzeige:{' '}
              <strong>
                {clubConfig?.privacy.playerNameMode === 'firstNameInitial'
                  ? 'Abgekürzte Vornamen (z. B. L. Weber)'
                  : 'Vollständige Namen (z. B. Lukas Weber)'}
              </strong>
              . Sensible Meldelisten-Felder (<strong>Spieler-ID</strong> und{' '}
              <strong>Geburtsjahr</strong>, insbesondere bei Jugendspielerinnen
              und -spielern) werden von dieser App weder gespeichert noch
              angezeigt. Kommentare zu Begegnungen übernimmt die App von
              dbv.turnier.de. Telefonnummern und E-Mail-Adressen lässt sie dabei
              weg.
            </p>
          </div>

          <div className="bw-sheet-block">
            <h2>
              5. Optionaler Online-Abgleich (Firebase Firestore) &amp; Feedback
            </h2>
            <p>
              Aktueller Modus:{' '}
              <strong>
                {adapterMode === 'firebase'
                  ? 'Online-Abgleich aktiv (Google Firebase Firestore)'
                  : 'Lokal-Modus aktiv (keine externe Datenbank)'}
              </strong>
              . Wird Firebase Firestore konfiguriert, erfolgt die
              Live-Übertragung von Spielergebnissen, Gegner-Aufstellungen
              und des öffentlichen Feedback-Bereichs über Infrastruktur der Google
              Ireland Limited / Google LLC. Einträge im Bereich{' '}
              <strong>Feedback</strong> (Name, Kategorie, Nachricht) sind für
              alle Besucher sichtbar.
            </p>
          </div>

          <div className="bw-sheet-block">
            <h2>6. Externe Links, PDF-Erstellung &amp; Unterschriften</h2>
            <p>
              Der PDF-Spielbericht wird vollständig lokal in Ihrem Browser
              erzeugt (keine Serverübertragung). Unterschriften der
              Mannschaftsführer stehen nur in diesem Browser und im PDF. Die App
              überträgt sie nicht. Sie lassen sich im Spielbericht wieder
              löschen. Erst beim aktiven Anklicken eines Links zu Google Maps,
              turnier.de oder WhatsApp verlassen Sie diese Seite.
            </p>
          </div>
        </section>
      </article>
    </div>
  );
}
