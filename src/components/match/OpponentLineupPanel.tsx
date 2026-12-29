import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../design/Button';
import { TextField } from '../../design/Field';
import { glueNumber } from '../../design/format';
import { Note } from '../../design/States';
import { submitGuestLineup } from '../../services/data/guestLineupService';
import {
  DISCIPLINE_META,
  getDisciplineOrderForTie,
  type DisciplineCode,
  type DisciplineMatch,
  type GuestLineup,
  type Tie,
} from '../../types/domain';

interface OpponentLineupPanelProps {
  tie: Tie;
  seasonId: string;
  guestToken: string;
  isValidToken: boolean;
  existingGuestLineup: GuestLineup | null;
  disciplines: DisciplineMatch[];
  onSubmitted: (next: GuestLineup) => void;
}

export function OpponentLineupPanel({
  tie,
  seasonId,
  guestToken,
  isValidToken,
  existingGuestLineup,
  disciplines,
  onSubmitted,
}: OpponentLineupPanelProps) {
  const oppKey = tie.isHome ? 'awayPlayers' : 'homePlayers';
  const disciplineOrder = useMemo(
    () => getDisciplineOrderForTie(disciplines),
    [disciplines],
  );

  const [submittedBy, setSubmittedBy] = useState(
    existingGuestLineup?.submittedBy ?? '',
  );
  const [lineup, setLineup] = useState<Partial<Record<DisciplineCode, string[]>>>(() =>
    buildInitialLineup(disciplineOrder, existingGuestLineup, disciplines, oppKey),
  );
  const dirtyRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    tone: 'good' | 'bad';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (dirtyRef.current) return;
    if (existingGuestLineup?.submittedBy) {
      setSubmittedBy(existingGuestLineup.submittedBy);
    }
    setLineup(
      buildInitialLineup(disciplineOrder, existingGuestLineup, disciplines, oppKey),
    );
  }, [existingGuestLineup, disciplines, disciplineOrder, oppKey]);

  const reuseNames = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const code of disciplineOrder) {
      for (const raw of lineup[code] ?? []) {
        const name = raw.trim();
        if (!name || seen.has(name)) continue;
        seen.add(name);
        out.push(name);
      }
    }
    return out;
  }, [lineup, disciplineOrder]);

  if (!isValidToken) {
    return (
      <section className="mt-6" aria-label="Gegner-Aufstellung">
        <Note tone="warning">
          <h2 className="font-semibold">
            Dieser Gegner-Link ist nicht mehr aktiv
          </h2>
          <p className="mt-1 text-ink-soft">
            Der BVM hat den Link gesperrt, oder er ist ungültig. Unten könnt ihr
            weiterhin den Live-Spielstand verfolgen.
          </p>
        </Note>
      </section>
    );
  }

  const updateSlot = (code: DisciplineCode, slotIndex: number, value: string) => {
    dirtyRef.current = true;
    setLineup((prev) => {
      const next = [...(prev[code] ?? [])];
      next[slotIndex] = value;
      return { ...prev, [code]: next };
    });
  };

  const applyReuse = (code: DisciplineCode, name: string) => {
    dirtyRef.current = true;
    setLineup((prev) => {
      const next = [...(prev[code] ?? [])];
      if (next.includes(name)) return prev;
      const emptyIndex = next.findIndex((entry) => !entry.trim());
      if (emptyIndex !== -1) next[emptyIndex] = name;
      else next[next.length - 1] = name;
      return { ...prev, [code]: next };
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);
    const hasAny = disciplineOrder.some((code) =>
      (lineup[code] ?? []).some((name) => name.trim().length > 0),
    );
    if (!hasAny) {
      setNotice({
        tone: 'bad',
        text: 'Bitte mindestens einen Spielernamen eintragen.',
      });
      return;
    }

    setSaving(true);
    const payload: GuestLineup = {
      tieId: tie.id,
      season: tie.season,
      guestToken,
      lineup: Object.fromEntries(
        disciplineOrder.map((code) => [
          code,
          (lineup[code] ?? []).map((entry) => entry.trim().slice(0, 60)),
        ]),
      ),
      ...(submittedBy.trim()
        ? { submittedBy: submittedBy.trim().slice(0, 60) }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    const result = await submitGuestLineup(seasonId, payload);
    setSaving(false);

    if (!result.ok) {
      setNotice({
        tone: 'bad',
        text: result.error ?? 'Aufstellung konnte nicht gespeichert werden.',
      });
      return;
    }

    dirtyRef.current = false;
    onSubmitted(payload);
    setNotice({
      tone: 'good',
      text:
        result.source === 'live'
          ? 'Vielen Dank! Eure Aufstellung ist jetzt live beim BVM sichtbar.'
          : 'Vielen Dank! Eure Aufstellung wurde gespeichert.',
    });
  };

  return (
    <section className="bw-guest-panel" aria-labelledby="guest-lineup-heading">
      <p className="bw-small font-semibold text-ink">
        Nur Aufstellung · Spielstände trägt der BVM ein
      </p>
      <h2 id="guest-lineup-heading" className="bw-title bw-guest-title mt-1">
        Eure Aufstellung · {glueNumber(tie.opponentName)}
      </h2>
      <p className="bw-small mt-1">
        Tragt hier eure Spielerinnen und Spieler für die {disciplineOrder.length}{' '}
        Disziplinen ein.
      </p>

      <form onSubmit={(event) => void handleSubmit(event)} className="mt-5">
        <TextField
          label="Dein Name (optional, z. B. Mannschaftsführer)"
          maxLength={60}
          value={submittedBy}
          onChange={(event) => {
            dirtyRef.current = true;
            setSubmittedBy(event.target.value);
          }}
          placeholder="Name"
          className="max-w-[26rem]"
        />

        <div className="bw-guest-grid">
          {disciplineOrder.map((code) => {
            const meta = DISCIPLINE_META[code];
            const values = lineup[code] ?? [];
            const suggestions = reuseNames
              .filter((name) => !values.includes(name))
              .slice(0, 6);

            return (
              <fieldset key={code} className="bw-guest-row">
                <legend className="font-semibold">
                  {meta.shortLabel}{' '}
                  <span className="font-normal text-ink-soft">
                    {meta.fullLabel}
                  </span>
                </legend>
                <div
                  className={`bw-guest-slots ${meta.playerSlots === 2 ? 'is-doubles' : ''}`}
                >
                  {values.map((val, slotIndex) => (
                    <TextField
                      key={`${code}-${slotIndex}`}
                      label={`${meta.shortLabel} Gegner Spieler ${slotIndex + 1}`}
                      isLabelHidden
                      maxLength={60}
                      value={val}
                      onChange={(event) =>
                        updateSlot(code, slotIndex, event.target.value)
                      }
                      placeholder={`Spieler/in ${slotIndex + 1}`}
                    />
                  ))}
                </div>
                {suggestions.length > 0 && (
                  <div className="bw-guest-reuse">
                    {suggestions.map((name) => (
                      <button
                        key={`${code}-${name}`}
                        type="button"
                        className="bw-chip"
                        onClick={() => applyReuse(code, name)}
                      >
                        + {name}
                      </button>
                    ))}
                  </div>
                )}
              </fieldset>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button type="submit" kind="main" icon="check" disabled={saving}>
            {saving ? 'Wird gesendet' : 'Aufstellung absenden'}
          </Button>
        </div>

        {notice && (
          <div className="mt-4">
            <Note tone={notice.tone} isStatus>
              {notice.text}
            </Note>
          </div>
        )}
      </form>
    </section>
  );
}

function buildInitialLineup(
  order: readonly DisciplineCode[],
  existing: GuestLineup | null,
  disciplines: readonly DisciplineMatch[],
  oppKey: 'homePlayers' | 'awayPlayers',
): Partial<Record<DisciplineCode, string[]>> {
  const init: Partial<Record<DisciplineCode, string[]>> = {};
  for (const code of order) {
    const meta = DISCIPLINE_META[code];
    const fromGuest = existing?.lineup[code];
    const fromDisc = disciplines.find((d) => d.code === code)?.[oppKey];
    init[code] = Array.from(
      { length: meta.playerSlots },
      (_, i) => fromGuest?.[i] ?? fromDisc?.[i] ?? '',
    );
  }
  return init;
}
