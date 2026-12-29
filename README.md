# BVM Liga im Design „Ballwechsel“

Dieses Projekt zeigt die BVM Liga des 1. BV Mülheim in einem neuen Aussehen. Es ist eine Vorschau. Die echte Seite bleibt, wie sie ist:
<https://diprajkadlag.github.io/bvm-liga/>

**Vorschau ansehen:** <https://diprajkadlag.github.io/bvm-liga-ballwechsel/>

<p>
  <img src="docs/bild-1.webp" width="240" alt="Live-Seite mit den Ergebnissen vom 19. Dezember">
  <img src="docs/bild-2.webp" width="240" alt="Spielseite">
  <img src="docs/bild-3.webp" width="240" alt="Liste der Mannschaften, dunkel">
</p>

## Die Idee

Ein Federball fliegt nicht wie ein Ball. Er steigt schnell, bremst in der Luft und fällt steil. An dieser Linie erkennt man Badminton
sofort. Auf dieser Seite ist jedes Spiel ein Flug über das Netz, und eine Saison ist ein langer Ballwechsel.

| Was man sieht | Bedeutung |
| --- | --- |
| Der Flug landet rechts vom Netz | Die Heimmannschaft hat gewonnen |
| Der Flug landet links vom Netz | Die Gastmannschaft hat gewonnen |
| Der Ball landet weit hinten | klarer Sieg |
| Der Ball fällt kurz hinter das Netz | knapper Sieg |
| Der Ball hängt an der Netzkante | Unentschieden |
| gepunktete Linie | Das Spiel kommt noch |

Die Regeln für Farben, Schrift und Aufbau stehen in [DESIGN.md](DESIGN.md).

## Was in der Vorschau anders ist

- Die Daten sind vom 28.12.2026. Sie ändern sich nicht.
- Nachnamen sind gekürzt.
- Alles, was jemand einträgt, bleibt nur im eigenen Browser. Andere sehen es nicht.
- Der Spielplan beginnt beim nächsten Spieltag. Ein Knopf darüber zeigt die früheren Spiele.
- Kapitän-Code zum Ausprobieren: `1234`

## Dieses Design auf die echte Seite bringen

Beide Projekte müssen auf dem Computer nebeneinander liegen. Diese Schritte ändern nur das Aussehen. Spieldaten, Datenbank und Kapitän-Code
der echten Seite bleiben.

1. Zeigen, was sich ändert: `node scripts/switch-main.mjs ../bvm-liga`
2. Ändern: `node scripts/switch-main.mjs ../bvm-liga --write`
3. Den Schritten folgen, die das Programm dann nennt.

Zurück zum alten Design geht es mit `git revert -m 1 HEAD`.

## Auf dem eigenen Computer starten

```bash
npm ci
npm run dev
```

Das ist die erste Fassung. Die Feinarbeit und die Tests im Browser folgen.
