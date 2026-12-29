import { Link } from 'react-router-dom';
import { useLeagueData } from '../context/LeagueDataContext';
import { Icon } from '../design/Icon';
import '../design/report.css';
import { Note } from '../design/States';

export function ImpressumPage() {
  const { withSeasonParam } = useLeagueData();

  return (
    <div className="bw-legal-wrap">
      <Link to={withSeasonParam('/live')} className="bw-legal-back">
        <Icon name="left" size={20} />
        <span>Zurück zu Live</span>
      </Link>

      <article className="bw-sheet">
        <header className="bw-sheet-head">
          <h1 className="bw-sheet-title">Impressum</h1>
          <p className="bw-sheet-lead">
            Angaben gemäß § 5 DDG (Digitale-Dienste-Gesetz) — Vorlage für den
            Verein / Betreiber
          </p>
        </header>

        <section className="bw-sheet-body" aria-label="Angaben zum Betreiber">
          <div className="bw-sheet-block">
            <h2>Verantwortlich für den Inhalt</h2>
            <p>
              [Vereinsname / z. B. 1. Badminton-Verein Mülheim an der Ruhr e. V.]
              <br />
              [Straße und Hausnummer]
              <br />
              [PLZ Ort, z. B. 45468 Mülheim an der Ruhr]
            </p>
          </div>

          <div className="bw-sheet-block">
            <h2>Vertreten durch</h2>
            <p>[Vorstand / Mannschaftsverantwortliche Person]</p>
          </div>

          <div className="bw-sheet-block">
            <h2>Kontakt</h2>
            <p>
              E-Mail: [kontakt@beispiel-verein.de]
              <br />
              Telefon: [optional]
            </p>
          </div>

          <div className="bw-sheet-block">
            <h2>Vereinsregister</h2>
            <p>
              Registergericht: [Amtsgericht]
              <br />
              Registernummer: [VR-Nummer]
            </p>
          </div>

          <Note tone="warning">
            <strong>Hinweis für den Betreiber:</strong> Bitte ersetzen Sie alle
            in eckigen Klammern gesetzten Platzhalter vor der öffentlichen
            Nutzung durch die offiziellen Angaben des Vereins oder der
            verantwortlichen Person.
          </Note>
        </section>
      </article>
    </div>
  );
}
