# Benutzerhandbuch — Takt

Takt ist eine lokale Anwendung zum Verwalten von Todos, zum Erfassen von Arbeitszeit und zum
Export dieser Zeit an ein externes Abrechnungstool. Sie läuft vollständig auf dem eigenen Rechner:
keine Cloud, kein Login, keine Übertragung, außer der einen, die man selbst auslöst, wenn man
exportiert.

Begriffe in diesem Handbuch folgen `docs/glossar.md`. Zwei davon sind von Anfang an wichtig, weil
sie sich leicht verwechseln lassen:

- **Vermerk** — die persönliche Notiz an einem Todo. Sie geht nie in den
  Abrechnungsexport; eine ausdrücklich heruntergeladene vollständige
  Datensicherung enthält sie selbstverständlich.
- **Leistung** — die Notiz an einer einzelnen Zeitbuchung. Sie geht beim Export an den Kunden.

Wer diese beiden vertauscht, merkt es meistens erst auf der Rechnung. Der Abschnitt „Die Leistung
einer Zeitbuchung eintragen" weiter unten erklärt, warum die Trennung so ernst genommen wird.

---

## Erste Schritte

Nach dem Start zeigt Takt zuerst das Dashboard. Links steht die Navigation, jederzeit sichtbar und
immer in derselben Reihenfolge: Dashboard, Todos, Kanban, Zeiterfassung, Buchungen, Export, Tags,
Einstellungen. Ein Klick auf einen Punkt wechselt die Ansicht, der aktuelle Punkt ist hervorgehoben.

An zwei Stellen zählt die Navigation mit: Neben „Todos" steht die Zahl offener Todos, neben
„Export" die Zahl noch nicht exportierter Buchungen. Beide Zahlen verschwinden, sobald nichts mehr
offen ist, statt eine Null anzuzeigen.

Über die Tastenkombination `Strg + K` (oder `/`, solange man gerade in keinem Eingabefeld steht)
öffnet sich die globale Suche von jeder Ansicht aus. `Escape` schließt sie wieder. Was sie findet,
steht weiter unten unter „Suchen und filtern".

## Fenster- und Anwendungsmenü

Die oberste Leiste ist auf allen Systemen in SuperTakt selbst gezeichnet (auch auf macOS, dort
ohne die farbigen Ampelknöpfe). Links stehen die Menüs **SuperTakt**, **Bearbeiten** und
**Hilfe** (Logo und Name zeigt nur die Seitenleiste); rechts liegen **Minimieren**, **Maximieren/Wiederherstellen** und **Schließen**.
Schließen und `Strg+Q` verhalten sich wie das Fensterkreuz früher und führen daher stets den
geordneten Beenden-Weg der Anwendung aus (Beenden-Sicherung, danach Beenden). Eine Rückfrage zu
einem laufenden Timer gibt es dabei nicht. Die Leiste
steht auch auf dem Entsperr- und dem Fehlerbild; dort sind „Einstellungen …“ und „Über SuperTakt“
gesperrt (mit Begründung), bis SuperTakt gestartet ist.

Mit `Alt` (allein gedrückt und losgelassen) oder `F10` erhält die Menüleiste den Fokus; derselbe
Tastendruck oder `Escape` gibt ihn an die vorherige Stelle zurück. `←`/`→` wechseln das Menü
(auch bei geöffnetem Menü), `↑`/`↓` die Einträge, `Pos1`/`Ende` springen im geöffneten Menü,
`Eingabe` oder Leertaste führt aus und `Escape` schließt das Menü. Die sichtbaren Kürzel gelten
direkt: `Strg+,` öffnet die Einstellungen, `Strg+Q` beendet; auf macOS sind es `⌘,` und `⌘Q` über
die dort zusätzlich vorhandene System-Menüleiste.

Steht die Sprache der Oberfläche auf Englisch, sind auch die Menüs der Leiste, die Sperrgründe, die
Fensterknöpfe und „Über SuperTakt“ englisch, und die Kürzel heißen `Ctrl+` statt `Strg+`. Der Wechsel
wirkt sofort. Bevor die Einstellungen geladen sind (etwa auf dem Entsperrbild), gilt die zuletzt
benutzte Sprache; ist keine gemerkt, Deutsch.

**Bearbeiten** wirkt auf das Textfeld, in dem man zuletzt war. Gibt es keines, keine Auswahl oder
ist es schreibgeschützt, sind die betroffenen Einträge gesperrt und nennen den Grund. Die
Feldkürzel (`Strg+Z`, `Strg+X`, `Strg+C`, `Strg+V`, `Strg+A`) funktionieren im Feld unverändert.
Kann das Fenster die Zwischenablage nicht lesen, ist „Einfügen“ im Menü gesperrt; `Strg+V` im
Feld geht weiterhin.

## Das Dashboard

Das Dashboard gibt einen schnellen Überblick, ohne dass man dafür eine andere Ansicht öffnen muss:
den gerade laufenden Timer, die heute erfasste Arbeitszeit, noch nicht exportierte Zeiten, offene
und erledigte Todos sowie die zuletzt bearbeiteten Todos. Die wichtigsten Handgriffe, allen voran
Timer starten und stoppen, lassen sich direkt von hier aus ausführen, ohne zuerst ein Todo zu
öffnen.

Hat mindestens ein Todo eine Frist, die bereits in der Vergangenheit liegt, zeigt das Dashboard
zusätzlich eine Kachel „Überfällig" mit deren Anzahl. Ohne ein solches Todo bleibt die Kachel weg,
statt eine Null anzuzeigen. Ein Klick auf „In der Todo-Liste zeigen" öffnet die Todo-Liste bereits
auf genau diese Todos gefiltert.

Die zuletzt bearbeiteten Todos sind eine Chronik, keine gefilterte Liste: Ein erledigtes Todo wird
hier nicht ausgeblendet, sondern mit seinem Erledigt-Kennzeichen angezeigt. Das unterscheidet das
Dashboard von den Pool-Ansichten, in denen erledigte Todos standardmäßig verschwinden (siehe
„Ein Todo als erledigt markieren").

## Todos anlegen und bearbeiten

### Ein neues Todo anlegen

Ein neues Todo braucht mindestens einen Titel. Dazu lassen sich Tags vergeben und, falls
vorhanden, eine Call-Nummer eintragen, über die das Add-in oder ein Export das Todo später
wiederfindet.

Standard-Tags, die in den Einstellungen festgelegt sind, tauchen im Anlageformular selbst nicht
auf: Sie stehen dort nicht zur Auswahl, damit dieselbe Regel nicht an zwei Stellen gepflegt werden
muss. Stattdessen ergänzt Takt sie automatisch, sobald das Todo gespeichert ist, und sagt in der
Bestätigung, welche dazugekommen sind, zum Beispiel „„Rechnung prüfen" ist gespeichert. Als
Standard-Tag kam „Intern" hinzu." Das gilt auf jedem Weg, auf dem ein Todo entsteht, auch beim
Anlegen aus dem Outlook-Add-in.

Im selben Formular lässt sich auch schon eine Frist setzen, muss aber nicht; siehe „Eine Frist
setzen" weiter unten. Mit einer Frist kann sich das Todo auch wiederholen; siehe „Ein Todo
wiederholen".

### Ein Todo bearbeiten

In der Detailansicht eines Todos lassen sich Titel, Tags und weitere Angaben ändern. Dort liegt
auch der Vermerk: ein Freitextfeld, das automatisch gespeichert wird und ausschließlich für die
eigene Verwendung gedacht ist. Es steht bewusst neben der Leistung der einzelnen Zeitbuchungen,
damit der Unterschied zwischen beiden auf einen Blick sichtbar bleibt.

### Eine Checkliste führen

In der Detailansicht steht unter „Erledigt“ die Checkliste: einfache Punkte mit Text und Häkchen. Ein Punkt
ist kein eigenes Todo und hat keine eigene Zeit, Frist, Tags oder Status.

**Anlegen.** Text eingeben, Enter, fertig. Der Punkt kommt ans Ende, und das Feld bleibt für den nächsten
offen. Ein Punkt hat höchstens 500 Zeichen. Fügen Sie mehrere Zeilen auf einmal ein, zeigt Takt sie zuerst zum
Bearbeiten, ein Punkt je Zeile, ohne Leerzeilen und Listenzeichen. Angelegt wird erst mit Enter oder „Punkte
hinzufügen“, höchstens 100 auf einmal. „Verwerfen“ oder Esc legt nichts an.

**Ändern.** Ein Klick auf den Text benennt den Punkt um: Enter oder das Verlassen des Felds speichert, Esc
verwirft. Zum Umsortieren ziehen Sie einen Punkt am Griff links. Abgehakte Punkte bleiben an ihrem Platz.
Dasselbe und „Löschen“ finden Sie im Menü „⋯“ am Punkt.

**Mit der Tastatur.** Steht der Fokus in der Zeile eines Punkts und nicht in einem Textfeld, gilt:

| Taste | Wirkung |
|---|---|
| Leertaste auf dem Häkchen | abhaken oder wieder öffnen |
| F2 | umbenennen |
| Alt+↑ / Alt+↓ | nach oben / nach unten |
| Entf | löschen |

**Gelöschtes zurückholen.** Nach dem Löschen bietet eine Meldung „Rückgängig“ an, in der Detailansicht
desselben Todos geht auch Strg+Z. Der Punkt kommt mit Text, Häkchen und an seinem Platz zurück. Haben Sie mehrere
gelöscht, holen Sie sie nacheinander zurück, den letzten zuerst. Wenn Sie die Meldung schließen oder Takt beenden,
geht das nicht mehr.

**Fortschritt.** Hat ein Todo Punkte, zeigen die Todo-Liste und die Kanban-Karte zum Beispiel „2 von 5“. Sind
alle abgehakt, wechselt das Symbol. Das Todo wird dadurch nicht erledigt, und „Erledigt“ hakt keine Punkte ab.
Offene Punkte verhindern das Erledigen nicht.

Die Checkliste bleibt wie der Vermerk in Takt: Sie steht in keinem Abrechnungsexport und nicht im
Outlook-Add-in. Die Datensicherung nimmt sie mit. Löschen Sie das Todo, sind auch seine Punkte weg. Die
globale Suche durchsucht die Punkte nicht.

### Ein Todo als erledigt markieren

Ein Todo lässt sich jederzeit als erledigt markieren, unabhängig von seinem Status und unabhängig
davon, in welchen Board-Spalten es gerade steht. Erledigt, Status und Board-Spalte sind drei
voneinander unabhängige Eigenschaften: Ein Todo kann den Status „Done" tragen und trotzdem nicht
erledigt sein, und ein erledigtes Todo kann weiterhin in einer Spalte stehen, die mit „Erledigt"
gar nichts zu tun hat. Keine Spalte gilt automatisch als „die Erledigt-Spalte" — nur eine Spalte,
deren Regel ausdrücklich nach „Erledigt" fragt, sammelt erledigte Todos (siehe „Wie eine Karte auf
eine Spalte kommt" weiter unten).

Solange ein Todo erledigt ist, wird es in den Pool-Ansichten standardmäßig ausgeblendet — nicht
weil es aus dem Pool entfernt wurde, sondern weil erledigte Todos dort per Voreinstellung nicht
angezeigt werden. Ein Schalter in der Filterleiste blendet sie bei Bedarf wieder ein; diese Wahl
merkt sich Takt je Ansicht.

Setzt oder hebt man das Erledigt-Kennzeichen von Hand auf, meldet Takt zugleich, ob und wo sich
dadurch etwas ändert: in welchen Pools oder Board-Spalten das Todo jetzt zusätzlich erscheint oder
aus welchen es verschwindet. Passt keine Regel auf die Änderung, bleibt die Meldung entsprechend
kurz. Was beim erneuten Starten des Timers auf einem erledigten Todo geschieht, steht weiter unten
unter einem eigenen Abschnitt, weil es der Punkt ist, an dem sich die meisten Rückfragen sammeln.

### Eine Frist setzen

Jedes Todo kann eine Frist tragen, muss aber nicht. Eine Frist ist ein Tag, keine Uhrzeit; sie
lässt sich beim Anlegen oder in der Detailansicht setzen, ändern und wieder entfernen — Letzteres,
indem man das Feld leer lässt. In der Oberfläche heißt sie ausschließlich „Frist", nicht
„Fälligkeitsdatum" und nicht „Deadline".

Solange eine Frist gesetzt ist, zeigt Takt einen von drei Zuständen: **Überfällig**, wenn der Tag
in der Vergangenheit liegt, **Heute fällig**, wenn er auf den heutigen Tag fällt, oder, wenn er
noch in der Zukunft liegt, schlicht das Datum ohne ein vorangestelltes Wort — das ist „später
fällig", nur eben ohne eigenes Ausrufezeichen auf dem Bildschirm. Ein Todo ohne Frist hat keinen
dieser Zustände und trägt auch keine leere Marke dafür. Diese Zustände werden bei jedem Blick auf
den Bildschirm neu berechnet und nicht gespeichert: Ein Todo, das gestern noch „heute fällig" war,
zeigt heute von selbst „überfällig", ohne dass irgendjemand etwas angefasst hätte.

Die drei Zustände gelten nur für offene Todos. Ist ein Todo erledigt, steht seine Frist überall als
schlichtes Datum da, ohne „Heute fällig" und ohne Warnfarbe. Wird es wieder geöffnet, zeigt Takt
sofort wieder den passenden Zustand.

Man sieht die Frist an zwei Stellen, ohne das Todo öffnen zu müssen: in der Todo-Liste und auf der
Kanban-Karte. An beiden Stellen lässt sich nach der Frist filtern (Überfällig, Heute fällig, Später
fällig, Ohne Frist), in der Todo-Liste zusätzlich danach sortieren, welche Frist zuerst oder zuletzt kommt.
Ein Todo ohne Frist steht dabei in beiden Sortierrichtungen ganz am Ende, statt mit einem
erfundenen Datum irgendwo mittendrin zu erscheinen.

**Eine Frist bewegt nichts.** Sie ändert nichts an Pools, an Board-Spalten und an Zeitbuchungen und
erscheint in keinem Export. Sie ist eine reine Anzeige- und Planungshilfe — dieselbe Datentrennung
wie beim Vermerk, nur aus einem anderen Grund: Eine Frist, die von sich aus eine Karte durchs Board
schöbe, wäre eine Überraschung, keine Hilfe.

### Ein Todo wiederholen

Ein Todo mit Frist kann sich wiederholen. Die Auswahl „Wiederholung" steht im Formular direkt unter
der Frist, beim Anlegen ebenso wie beim Bearbeiten. Ohne Frist ist sie gesperrt.

Zur Wahl stehen **Täglich**, **Werktags** (Montag bis Freitag, auch an Feiertagen) sowie
wöchentlich, monatlich und jährlich passend zur gewählten Frist. Unter **Eigene Regel …** legen Sie
einen Abstand von 1 bis 99 Tagen, Wochen, Monaten oder Jahren fest, bei Wochen dazu die Wochentage,
zum Beispiel „Alle 2 Wochen am Dienstag und Donnerstag". Größere Wochenabstände zählen ab der Woche
der Frist, und eine Woche beginnt am Montag. Passt die gewählte Frist nicht zu den Wochentagen,
bleibt sie trotzdem der erste Termin. Unter der Auswahl steht, welche Frist als Nächstes käme, wenn
Sie das Todo heute erledigten.

Fällt eine monatliche Wiederholung auf den 29., 30. oder 31., gilt in kürzeren Monaten der letzte
Tag und danach wieder der ursprüngliche. Eine jährliche Wiederholung am 29. Februar fällt in Jahren
ohne diesen Tag auf den 28. Februar.

**Das nächste Todo entsteht beim Erledigen**, gleich ob in der Liste, in den Details oder auf dem
Board. Seine Frist ist der erste Termin nach der bisherigen Frist, der nicht vor heute liegt;
verpasste Termine sammeln sich also nicht an. Es übernimmt Titel, Tags, Priorität, Schätzung,
Uhrzeit der Frist, Vermerk, die Einstellungen „Ohne Abrechnung" und „Ohne Nachweis" und die
Checkliste ohne Häkchen. Zeiten, Anhänge, E-Mails und Call-Nummer bleiben beim erledigten Todo. Die
Meldung nennt die neue Frist, und „Zum neuen Todo" öffnet es.

**Rückgängig machen:** Nehmen Sie das Erledigen zurück, verschwindet das neue Todo wieder, solange
daran nichts geändert wurde und das alte noch eine Frist hat. Die Wiederholung gilt dann wieder für
das alte. Sonst bleibt das neue Todo bestehen, so wie es gerade ist, und Takt sagt das in der Meldung.
Speichern ohne Änderung zählt nicht als Änderung; eine Änderung, die Sie selbst wieder zurückdrehen,
zählt dagegen schon.

Starten Sie auf dem erledigten Todo den Timer, ist es wieder offen. Eine von Hand nachgetragene
Buchung lässt es erledigt. In beiden Fällen bleibt das neue Todo unberührt.

In der Todo-Liste und auf der Kanban-Karte steht neben der Frist ein Umlaufsymbol, in den Details
die Regel in Worten. Ändern oder entfernen lässt sie sich über „Bearbeiten". Wer die Frist leert,
entfernt beim Speichern auch die Wiederholung.

Löschen Sie das Todo, das die Wiederholung trägt, endet die Reihe. Löschen Sie nur ein erledigtes,
dessen Wiederholung schon auf das nächste übergegangen ist, läuft sie weiter.

### Anhänge an ein Todo hängen

Ein Todo kann beliebig viele Anhänge tragen, in drei Arten:

- **Verweis** — eine Adresse. Ein Klick öffnet sie im Browser.
- **Datei** — ein Pfad auf dem eigenen Rechner. Ein Klick öffnet sie mit der Standardanwendung des
  Systems, genau wie ein Doppelklick im Dateimanager.
- **Bild** — Takt legt eine Kopie der Datei neben den eigenen Daten ab und zeigt sie als
  Vorschaubild. Verschiebt man später die ursprüngliche Datei, bleibt das Vorschaubild trotzdem
  erhalten, weil Takt mit der Kopie arbeitet. Ein Klick öffnet nichts nach draußen; die größere
  Ansicht bleibt innerhalb von Takt.

Beim Hinzufügen wählt man zuerst die Art, dann füllt sich das passende Feld: eine Adresse, ein
Dateipfad oder eine Bilddatei, dazu wahlweise ein Titel. Ohne Titel zeigt die Liste stattdessen ein
lesbares Stück der Adresse oder des Pfades — nie eine leere Zeile.

**Vor dem Öffnen einer Datei fragt Takt bei jedem Klick nach**, und die Frage nennt den
vollständigen Pfad und den Dateinamen: Eine Datei mit der Standardanwendung zu öffnen ist dasselbe
wie sie im Dateimanager per Doppelklick zu starten. Trägt die Datei eine Endung, mit der
üblicherweise Programme oder Befehlsfolgen laufen, sagt der Dialog das ausdrücklich, und der
Bestätigungsknopf heißt dann „Ausführen" statt „Öffnen". Diese Rückfrage lässt sich nicht
abschalten — es gibt kein Kontrollkästchen „nicht mehr fragen", und das ist Absicht: Sie ist die
letzte Gelegenheit, eine unerwartete Datei zu erkennen, bevor sie startet. Bei einem Verweis gibt
es diese Frage nicht; ein Browser zu öffnen ist der erwartete, harmlose Fall. Ein **Bild** öffnet
ohnehin nichts nach draußen, also fragt hier auch nichts.

Ein Anhang, der sich nicht mehr öffnen lässt — weil die Datei verschoben oder gelöscht wurde, eine
Adresse ungültig geworden ist oder ein Bild sich nicht mehr lesen lässt —, verschwindet nicht
einfach aus der Liste. Er bleibt stehen und sagt an seiner Stelle, was los ist.

Nichts öffnet sich von selbst: kein Vorabladen, keine Vorschau, die im Hintergrund etwas startet.
Ein Anhang öffnet ausschließlich auf einen eigenen Klick. Und wie der Vermerk gelangt kein Anhang
in einen Export — er ist Arbeitsfläche, keine Rechnungsangabe.

**Über das Outlook-Add-in entstehen keine Anhänge.** Das ist keine vorübergehende Einschränkung,
sondern Absicht: Ein Anhang, der aus einer E-Mail heraus entstünde, wäre ein von außen
geschriebener Befehl, etwas auf dem eigenen Rechner zu öffnen. Es gibt dafür im Add-in keine
Schaltfläche und keinen Weg — auch nicht am Hinweis auf ein bereits vorhandenes Todo, siehe „Die
Call-Nummer und bereits bestehende Todos" weiter unten.

## Tags und Ordner verwalten

### Tags anlegen und einem Todo zuweisen

Tags lassen sich in beliebiger Zahl anlegen und einem Todo frei zuweisen, unter anderem für
Projekte, Kunden, Aufgabenarten, Abteilungen oder Prioritäten. Ein Todo kann beliebig viele Tags
gleichzeitig tragen.

### Tags in Ordnern organisieren

Tags lassen sich in Ordnern ablegen, und Ordner lassen sich beliebig tief ineinander verschachteln.
Ein Ordner darf dabei nicht unter einem seiner eigenen Unterordner landen: Verschiebt man ihn
versehentlich dorthin, lehnt Takt das ab und erklärt, warum: „Ein Ordner kann nicht unter einen
seiner eigenen Unterordner. Takt lehnt das ab, statt einen Zyklus anzulegen." Die Auswahl im
Verschiebedialog schließt zum jetzigen Stand nur den Ordner selbst aus, nicht seine Unterordner;
den unzulässigen Zielordner erkennt man also am Hinweis nach der Auswahl, nicht schon daran, dass
er fehlen würde.

## Todo-Pools einrichten

Ein Pool bündelt Todos über eine Regel. Diese Regel ist dieselbe Struktur wie bei den
Kanban-Spalten im übernächsten Abschnitt — ein Pool und eine Board-Spalte sind sogar dieselbe
Sache an zwei verschiedenen Stellen, siehe „Wie eine Karte auf eine Spalte kommt" weiter unten.

Eine Regel prüft bis zu fünf Bedingungen zugleich, und jede zusätzlich genannte grenzt weiter ein:

- **Erforderliche Tags** — die genannten Tags müssen vorhanden sein. Eine Einstellung legt fest,
  ob eines davon reicht („Mindestens eines davon") oder ob das Todo alle genannten tragen muss
  („Jedes der genannten").
- **Ausgeschlossene Tags** — keiner der genannten Tags darf am Todo hängen.
- **Status** — das Todo muss einen der ausgewählten Status tragen.
- **Erledigt** — nur erledigte Todos, nur unerledigte, oder beides.
- **Exportstatus** — nur Todos mit mindestens einer noch nicht abgerechneten Buchung, nur mit
  mindestens einer abgerechneten, oder beides.

Ein genannter Tag-Ordner, zum Beispiel „Kunden", steht dabei auch für alles, was unmittelbar in
ihm liegt, und, falls gewünscht, auch für seine Unterordner, beliebig tief.

Jede der fünf Bedingungen lässt sich auch auf „Alle" stellen. Das heißt nicht „trifft alles",
sondern „schränkt nicht ein" — die übrigen Bedingungen entscheiden dann allein. Stehen alle fünf
auf „Alle", ist die Regel leer und trifft deshalb **nichts**, nicht etwa alles: Eine gerade erst
angelegte Regel enthält so lange kein Todo, bis mindestens eine Bedingung genannt ist.

Wichtig zu wissen: Die Mitgliedschaft in einer Regel wird nicht gespeichert, sondern bei jeder
Anzeige neu aus den aktuellen Tags und dem aktuellen Zustand des Todos berechnet. Das ist auch der
Grund, warum ein reaktiviertes Todo ohne weiteres Zutun wieder in seinem Pool erscheint, siehe
„Was passiert, wenn der Timer auf einem erledigten Todo startet".

## Standard-Tags festlegen

In den Einstellungen lässt sich festlegen, welche Tags jedes neu angelegte Todo automatisch
bekommt, ganz gleich auf welchem Weg es entsteht, auch aus dem Outlook-Add-in. Ist noch kein Tag
angelegt, weist die Einstellungsseite darauf hin, zuerst Tags anzulegen, bevor sich einer als
Standard setzen lässt. Ist kein Standard-Tag gesetzt, entstehen neue Todos ohne Tags, und damit
passt vorerst auch keine Poolregel auf sie.

## Mit dem Kanban-Board arbeiten

### Wie eine Karte auf eine Spalte kommt

Eine Spalte des Kanban-Boards ist dieselbe Sache wie ein Pool: eine Regel mit denselben fünf
Bedingungen, die im Abschnitt „Todo-Pools einrichten" beschrieben sind. Was eine Spalte von einem
Pool unterscheidet, ist ausschließlich, wo sie erscheint — nur im Bereich der Pools, nur auf dem
Board, oder an beiden Stellen zugleich.

**Eine Karte wechselt die Spalte von selbst, sobald sich am Todo etwas ändert, das eine Regel
abfragt:** ein Tag, der Status, das Erledigt-Kennzeichen oder der Exportstatus einer seiner
Buchungen. Aus demselben Grund kann eine Karte auch in mehreren Spalten gleichzeitig stehen, wenn
sie auf mehrere Regeln zugleich passt — das ist kein Fehler, sondern die unmittelbare Folge davon,
dass Spalten Regeln sind und keine feste Schublade.

### Karten ziehen und verschieben

Karten lassen sich mit der Maus auf eine andere Spalte ziehen — **aber nur auf Spalten, bei denen
Sie eine Ablage-Aktion eingestellt haben.** Eine Spalte ohne Ablage-Aktion ist kein Ablageziel;
das ist bei allen Spalten so, bis Sie etwas einstellen. Takt setzt von sich aus keine Tags,
keinen Status und kein Erledigt: Es geschieht nur, was Sie für die Spalte festgelegt haben.

**Ablage-Aktion einstellen.** Im Spaltenmenü „Ablage-Aktion einstellen" (oder im Formular „Regel
bearbeiten", Abschnitt „Beim Hineinziehen"). Möglich sind, beliebig kombiniert: einen Status
setzen, Tags hinzufügen, Tags entfernen, „Erledigt" setzen oder aufheben. Der Exportstatus gehört
nicht dazu. Der Abschnitt gilt für Regeln, die auf dem Board erscheinen; bei Anzeigeort „Pool"
bleibt eine gespeicherte Aktion erhalten, wird aber nicht angezeigt. Eine Spalte mit Aktion nennt
sie im Formular „Regel bearbeiten" und beim Ziehen im Ablageband der Spalte („Beim Hineinziehen: …"); im Ruhezustand steht sie nicht mehr unter dem Spaltenkopf. Dort steht nur noch eine Warnzeile, wenn die Regel nichts treffen kann (zum Beispiel ohne Bedingung).

**Während des Ziehens** nennt jede Spalte, ob sie ein Ablageziel ist („Hier ablegen", „Loslassen
zum Ablegen"), keines ist („Kein Ablageziel") oder die Ausgangsspalte. Das steht als Text da, nicht
nur als Linienform oder Farbe. Auf einer Spalte ohne Ablage-Aktion oder auf der Ausgangsspalte
ändert Loslassen nichts. Eine Spalte, die kein Ablageziel ist, meldet das nach dem Loslassen.

**Mitlaufen beim Ziehen.** Halten Sie die Karte nahe an den linken oder rechten Rand des Boards, läuft
das Board in diese Richtung mit, umso schneller, je näher Sie am Rand sind. In einer langen Spalte gilt
dasselbe am oberen und unteren Rand. So erreichen Sie in einem Zug auch eine Spalte, die anfangs nicht zu
sehen ist. Das Board hält an, sobald Sie den Rand verlassen, loslassen oder Esc drücken.

**Ohne Ziehen:** Im Kartenmenü gibt es „Verschieben nach …" mit allen Spalten, die eine
Ablage-Aktion haben. Nichts ist vorgewählt. Das Ergebnis ist dasselbe wie beim Ziehen.

**Was beim Ablegen geschieht.** Takt führt die Ablage als eine Handlung aus. Es prüft vorher, ob
die Karte danach die Regel der Zielspalte erfüllt. Ist das nicht der Fall, wird **nichts**
geändert, und die Meldung nennt die fehlende Bedingung. Sonst wird alles zusammen geschrieben. Die
Meldung nennt, wohin die Karte gewandert ist, woher, und wo sie weiterhin steht, und bietet
„Rückgängig" an. „Rückgängig" setzt alle durch die Ablage geänderten Felder in einem Schritt
zurück, gilt nur für die **letzte** Ablage und wird abgelehnt, wenn sich das Todo seitdem geändert
hat. Steht die Karte schon so da, wie die Aktion es verlangt, meldet Takt „Nichts geändert". „Erledigt" setzen
oder aufheben läuft wie „Als erledigt markieren" und „Erledigt zurücknehmen", auch für einen
laufenden Timer.

**Reihenfolge in einer Spalte.** Sie bleibt, wie sie war: nach Priorität oder nach dem
Änderungsdatum. Karten lassen sich nicht von Hand innerhalb einer Spalte sortieren.

**Ablage-Aktion, die ihre eigene Regel nie erfüllen kann.** Beim Speichern weist das Formular
darauf hin („Gespeichert. Aber …") — zum Beispiel, wenn die Regel ein Tag verlangt, das die
Aktion nicht setzt. Speichern ist trotzdem möglich; Karten, die hierher gezogen werden, werden dann
abgelehnt.

### Viele Spalten im Blick behalten

**Einklappen.** Der Pfeil im Spaltenkopf klappt eine Spalte auf einen schmalen Streifen mit Name und Anzahl
ein; ein Klick auf den Streifen klappt sie wieder aus. Mit der Tastatur geht beides mit Enter oder
Leertaste. Takt merkt sich das auch über einen Neustart. Eine eingeklappte Spalte mit Ablage-Aktion bleibt
ein Ablageziel.

**Breite der Spalten.** Unter „Einstellungen“ steht in der Karte „Darstellung“ die Auswahl „Breite der
Kanban-Spalten“ mit „Schmal“, „Normal“ und „Breit“. Sie gilt für alle Spalten gemeinsam, wirkt sofort und bleibt
über einen Neustart erhalten; die Datensicherung nimmt sie mit. Voreingestellt ist „Normal“. Eingeklappte Spalten
und ein Board mit nur einer Spalte behalten ihre Breite.

**Weitere Spalten am Rand.** Liegen links oder rechts Spalten außerhalb des sichtbaren Bereichs, stehen dort
ein Pfeil und ihre Anzahl. Ein Klick darauf zeigt die nächsten Spalten.

### Karten suchen und filtern

Über dem Board suchen Sie nach Titel oder Call-Nummer und filtern nach Tags, Frist und Priorität. Wählen Sie mehrere Tags,
muss eine Karte alle davon tragen. „Erledigte einblenden“ nimmt erledigte Todos dazu. Die Filter gelten für
alle Karten einer Spalte, auch für die noch nicht geladenen, und die Anzahl im Spaltenkopf zählt nur die
Treffer. Gesetzte Filter stehen unter der Leiste und lassen sich einzeln oder alle zusammen entfernen. Passt
in einer Spalte keine Karte, steht das dort. Die Filter gelten, solange das Board offen ist.

### Ein Todo direkt in einer Spalte anlegen

Das Pluszeichen im Spaltenkopf öffnet die Schnelleingabe: Titel eingeben, Enter, fertig. Das Feld bleibt für
das nächste Todo offen; Esc schließt es. Ein angefangener Titel steht beim nächsten Öffnen wieder da, solange
Sie auf dem Board bleiben.

Unter dem Feld steht, womit das Todo angelegt wird: die Tags und der Status, die die Regel der Spalte
eindeutig verlangt. Verlangt sie mindestens eines von mehreren Tags, ist das erste vorausgewählt, und Sie
können wechseln. „Im Formular ergänzen“ öffnet das vollständige Formular mit Titel, Tags und Status.

Erscheint das neue Todo nicht in der Spalte, etwa weil die Regel inzwischen geändert wurde, oder blendet ein Filter es aus, sagt Takt das und bietet „Todo
öffnen“ an. Schlägt das Anlegen fehl, bleibt der Titel stehen.

Lässt sich aus der Regel nichts Eindeutiges ableiten, gibt es keine Schnelleingabe, zum Beispiel wenn sie nur
Ordner oder nur Ausschlüsse nennt oder nur erledigte Todos zeigt. Es gibt sie auch nicht, wenn das neue Todo
gar nicht in die Spalte käme: weil eines seiner Tags oder eines Ihrer Standard-Tags dort ausgeschlossen ist
oder weil der Standardstatus nicht zu den verlangten Status gehört. Nennt eine solche Regel einzelne Tags,
öffnet das Pluszeichen wie bisher das Formular.

### Prioritätsfarbe

Jede Priorität hat eine Farbe aus einer festen Palette von acht Farben (Blau, Türkis, Grün, Ocker,
Orange, Rot, Magenta, Purpur). Sie wählen oder ändern sie unter Einstellungen → Prioritäten. Beim
Anlegen steht „Automatisch" vorgewählt: Takt vergibt dann eine Farbe der Palette, bevorzugt eine
noch ungenutzte, und speichert sie. Bestehende Prioritäten haben nach dem Update je eine Farbe.
Auf dem Board zeigt eine Karte mit Priorität links einen Streifen in dieser Farbe; der Name der
Priorität steht immer als Text an der Karte. Karten ohne Priorität haben keinen Streifen.

### Tag-Farbe

Jedes Tag hat eine Farbe aus derselben Palette wie die Prioritäten (Blau, Türkis, Grün, Ocker, Orange,
Rot, Magenta, Purpur). Sie steht als kleiner Punkt vor dem Namen des Tags: in der Tag-Eingabe, in der
Detailansicht, an der Fläche, die sich an Karte und Liste über der Tag-Zahl öffnet, und in der
Tag-Verwaltung. An Karte und Liste zeigt die Zahl der Tags bis zu drei Punkte in den Farben der ersten
drei Tags. Der Name des Tags steht immer als Text daneben — die Farbe allein sagt nie, welches Tag es ist.

Wählen oder ändern Sie die Farbe unter Einstellungen → Tags: beim Anlegen („Tag“) steht „Automatisch“
vorgewählt, bei „Bearbeiten“ wählen Sie eine der acht Farben. Legen Sie ein Tag ohne Farbwahl an — in der
Tag-Eingabe eines Todos oder über das Outlook-Add-in —, vergibt SuperTakt eine Farbe, bevorzugt eine, die
bei Ihren Tags noch selten vorkommt, und behält sie. Tags aus der Zeit vor dem Update haben danach je eine
Farbe; frühere Farbwerte wurden dem Farbton nach der nächsten Palettenfarbe zugeordnet und stehen im
Dialog „Tag bearbeiten“. Ordner haben keine Farbe.

### Eine Spalte anlegen, umbenennen oder ändern

Über „Spalten des Boards" lässt sich eine neue Spalte anlegen. Ebenso lässt sich dort eine bereits
bestehende Regel aus den Pools zusätzlich als Spalte übernehmen („Als Spalte aufnehmen") — dieselbe
Regel erscheint dann zusätzlich auf dem Board, ohne kopiert zu werden. „Vom Board nehmen" macht das
wieder rückgängig; die Regel selbst bleibt dabei vollständig erhalten, nur ihr Anzeigeort ändert
sich, und die Meldung dazu bietet einen Rückgängig-Knopf an, statt vorher nachzufragen, weil sich
die Handlung jederzeit vollständig zurücknehmen lässt.

Am Kopf jeder Spalte lassen sich zwei unterschiedliche Dinge tun, und sie heißen deshalb auch
unterschiedlich: **„Umbenennen"** ändert nur den Namen der Regel, **„Regel bearbeiten"** öffnet das
vollständige Formular mit allen fünf Bedingungen.

### Ein Todo direkt aus dem Board öffnen

Jede Karte lässt sich direkt öffnen, um das dahinterliegende Todo zu bearbeiten, ohne den Umweg
über die Todo-Liste.

### Herkunft der Spalten

Vor der ersten Veröffentlichung wies eine interne Reihenfolge jeder Karte ihren Platz in einer
Spalte zu. Diese Reihenfolge wurde aber nie tatsächlich vom Benutzer gesetzt, und die Umstellung
auf regelbasierte Spalten hat sie ersatzlos abgelöst. Jede ausgelieferte Fassung von Takt kennt
bereits ausschließlich das heutige, regelbasierte Board: Kein bestehender Datenbestand ist von
dieser Umstellung betroffen. Falls sie es doch einmal gewesen wäre: Kein Todo wäre dabei verloren
gegangen oder verschoben worden. Es bliebe mit Status, Tags und allen erfassten Zeiten vollständig
in der Todo-Liste, und der Status bliebe weiterhin eine eigene Eigenschaft des Todos, unabhängig
von der Spalte, in der die zugehörige Karte gerade steht.

## Zeit erfassen

### Den Timer starten und stoppen

Der Timer ist das Bedienelement, mit dem Arbeitszeit erfasst wird. Er lässt sich aus einem Todo
heraus, von einer Kanban-Karte oder aus der Zeile in der Todo-Liste starten und stoppen. Jeder
Stopp erzeugt eine neue Zeitbuchung mit Startzeit, Endzeit und der daraus berechneten Dauer.

Läuft der Timer kürzer als eine Sekunde, entsteht keine Buchung. Das ist der versehentliche
Doppelklick auf „Start", nicht geleistete Arbeit, und Takt meldet das auch nicht als Fehler.

### Den Timer oben rechts starten

Läuft kein Timer, zeigt die Leiste oben rechts „Kein Timer läuft.“ und genau einen Knopf: **Timer
starten**. Ein Klick startet sofort einen Timer ohne Aufgabe — es öffnet sich kein Dialog und
man wählt nichts aus. Die Leiste zeigt dann die laufende Zeit, „Ohne Aufgabe“, den Knopf
„Aufgabe zuweisen“ und „Stoppen“.

Wohin die Zeit gehört, entscheidet man später: Mit „Aufgabe zuweisen“ legt man bei laufendem
Timer ein bestehendes oder neues Todo fest, und der Timer läuft ohne Unterbrechung weiter. Beim
Stoppen fragt Takt nach dem Ziel; „Später zuweisen“ legt die Zeit unter „Nicht zugeordnet“ in der
Zeiterfassung ab. Nicht zugeordnete Zeit wird nicht exportiert, bis sie einem Todo zugewiesen ist.

Ist unter „Einstellungen“ → „Timer“ **Leistung beim Stoppen abfragen** eingeschaltet, zeigt der
Dialog „Zeit zuordnen“ beim Stoppen ein Feld **Leistung** — dasselbe wie beim Stoppen eines Timers
mit Aufgabe, vorbelegt mit bereits erfasstem Text. Beim Aufteilen gibt es je Teil ein Feld. Das Feld
darf leer bleiben. Was dort steht, wird mit der Zuweisung gespeichert; bei „Später zuweisen“ bleibt
es an der nicht zugeordneten Zeit und steht beim späteren Zuweisen wieder da (mehrere Teiltexte
stehen dann untereinander). Ist die Einstellung ausgeschaltet, erscheint der Dialog ohne dieses
Feld. Ein Timer, der noch keine volle Sekunde läuft, wird ohne Dialog gestoppt und nichts gebucht.

Die Zeiterfassung selbst erreicht man über „Zeiterfassung“ in der Navigation; manuelle Buchungen
funktionieren unverändert. Der Start auf einem Todo (Detailansicht, Todo-Liste, Kanban-Karte)
bleibt, wie er war, und die Leiste zeigt dann das Todo statt „Ohne Aufgabe“.

### Was passiert, wenn zwei Timer gestartet werden

Es läuft immer höchstens ein Timer gleichzeitig. Startet man einen zweiten, während bereits einer
läuft, fragt Takt zuerst nach, ob der laufende gestoppt werden soll. Ohne diese Bestätigung ändert
sich nichts; wird sie erteilt, stoppt der alte Timer und der neue beginnt in einem Zug, ohne dass
dazwischen ein Moment entsteht, in dem gar kein Timer oder aus Versehen zwei Timer laufen.

Stoppen und Starten sind **ein** Schritt. Klappt er nicht — etwa weil es das neue Todo nicht mehr gibt, eine
Abwesenheit noch auf Zuordnung wartet oder nicht gespeichert werden kann —, ist nichts geschehen: Der bisherige Timer
läuft weiter, nichts ist gebucht, und der Dialog bleibt offen und nennt den Grund. Die eingetragene Leistung steht noch
im Feld. Läuft inzwischen ein anderer Timer als der, nach dem gefragt wurde (zum Beispiel aus dem Outlook-Add-in
gestartet), wird nicht gewechselt und die Leistung nicht auf den anderen gebucht; die Anzeige lädt neu. Der Dialog
sagt dann, was zu tun ist: abbrechen, nachsehen, welcher Timer läuft, und bei Bedarf erneut wechseln; wartet inaktive
Zeit, diese zuerst zuordnen. Das gilt auch, wenn der Wechsel schon geklappt hat und nur die Antwort verloren ging:
Ein zweites Bestätigen bucht nichts doppelt. Lief der bisherige Timer länger als 24 Stunden, fragt der Dialog zusätzlich
nach dem tatsächlichen Ende.

### Den laufenden Timer am Symbol in der Taskleiste erkennen

Solange ein Timer läuft, sieht man das auch dann, wenn das Fenster von SuperTakt im Hintergrund oder minimiert ist:

- **Windows:** Auf dem SuperTakt-Symbol in der Taskleiste erscheint unten rechts ein kleiner grüner Kreis mit weißem
  Wiedergabe-Dreieck. Der weiße Rand sorgt dafür, dass er sich auch von einer dunklen Taskleiste abhebt; das Dreieck
  sagt es ohne Farbe. Läuft kein Timer, ist das Symbol unverändert.
- **macOS:** Das Dock-Symbol trägt eine Plakette mit einem Punkt.
- **Linux:** Es gibt kein Zeichen am Symbol. Der laufende Timer steht weiterhin in der Kopfzeile der Anwendung.

Das Zeichen zeigt nur, **dass** ein Timer läuft — keinen Aufgabentitel und keine Zeit. Es verrät also auch bei einer
Bildschirmfreigabe nichts. Es folgt jedem Wechsel: Start, Stopp, Wechsel auf ein anderes Todo und ein Timer, der anderswo
gestartet wurde (zum Beispiel aus Outlook). Was Sie in SuperTakt selbst tun, zeigt das Zeichen ohne Verzögerung, sobald
der Dienst geantwortet hat; bei einem Wechsel auf ein anderes Todo bleibt es stehen, es blinkt nicht. Ein Timer, der
in einem anderen Fenster oder in Outlook gestartet oder beendet wurde, erscheint bei reagierendem Dienst typischerweise nach
höchstens fünf Sekunden (der lokale Dienst meldet Änderungen nicht von selbst, SuperTakt fragt deshalb für das Zeichen alle
zwei Sekunden kurz nach, gerechnet ab dem Start der letzten Abfrage, und wartet auf eine Antwort höchstens zwei Sekunden;
danach wird die Anfrage abgebrochen, und eine spät eintreffende Antwort ändert das Zeichen nicht). Das ist ein Zielwert,
keine Zusage: Wie schnell das Betriebssystem SuperTakt Rechenzeit gibt und wie schnell die Verbindung zum lokalen
Dienst antwortet, kann SuperTakt nicht beeinflussen. Ist der lokale Dienst
nicht erreichbar, bleibt das Zeichen zunächst stehen; nach drei Fehlversuchen in Folge (je nach Art des Ausfalls etwa sechs bis zwölf Sekunden) wird es
entfernt und erscheint wieder, sobald der Dienst antwortet. Dabei erscheint keine Fehlermeldung. Ist der Timer wegen
einer erkannten Abwesenheit angehalten (die Rückfrage dazu steht offen), gilt er nicht als laufend, und das Zeichen
verschwindet. Kann das Betriebssystem das Zeichen nicht setzen, arbeitet SuperTakt unbeeinträchtigt
weiter; der Vorfall wird ohne Aufgaben- oder Personendaten im Startprotokoll vermerkt.

### Was passiert, wenn der Timer auf einem erledigten Todo startet

Das ist der Punkt im ganzen Produkt, an dem am häufigsten nachgefragt wird, deshalb ausführlich:

Startet man den Timer auf einem Todo, das als erledigt markiert ist, hebt Takt das
Erledigt-Kennzeichen automatisch auf. Das Todo gilt danach wieder als offen und erscheint erneut
in seinen Pool-Ansichten, weil es sie durch das Erledigt-Kennzeichen nie wirklich verlassen hatte,
sondern nur ausgeblendet war.

**Der Status ändert sich dabei nicht.** Ob sich dadurch aber auch etwas an den Board-Spalten
ändert, hängt von deren Regeln ab: Fragt eine Spalte nach „Erledigt", verlässt die Karte sie in dem
Moment, in dem das Todo wieder als offen gilt; fragt eine andere Spalte nach „unerledigt", erscheint
die Karte dort neu. Das ist keine Ausnahme, sondern dieselbe Regel, die für jede andere Änderung am
Todo ebenso gilt — nur der Status selbst bleibt von einem Timerstart unberührt.

Takt meldet den Vorgang ausdrücklich, statt ihn stillschweigend zu vollziehen. Eine Meldung wie
„Timer gestartet. „Rechnung prüfen" ist wieder offen." nennt den Titel des Todos, und ein zweiter
Satz sagt dazu, in welchem Pool oder welchen Spalten es jetzt erscheint und aus welchen es
verschwunden ist — oder dass derzeit keine Regel auf das Todo passt. Ein Rückgängig-Knopf an
derselben Meldung stoppt den gerade gestarteten Timer wieder, verwirft die eben entstandene
Buchung und setzt das Todo erneut auf erledigt, falls man den Timer aus Versehen gestartet hat.

### Wenn die Rückfrage nach einer Abwesenheit die Zeit nicht bucht

Nach einer erkannten Abwesenheit fragt Takt mit „Willkommen zurück“, worauf die Zeit gehört.
Vorausgewählt ist nichts: Wählen Sie **Pause**, **Gearbeitet** oder **Aufteilen**. Bis dahin heißt der
Hauptknopf „Zeit zuordnen“ und bucht nichts; ein Versuch nennt, dass zuerst eine Möglichkeit zu wählen
ist. „Später“ behält eine getroffene Wahl für dieselbe Abwesenheit, eine neue beginnt ohne Wahl.

Lehnt Takt die Zuordnung ab, bleibt der Dialog offen, **nichts** ist halb gebucht, und die Rückfrage
steht weiter offen. Der Dialog nennt jetzt, was abgelehnt wurde: die Meldung des Dienstes, den
Fehlercode (zum Beispiel `validation_error`) und, wo es eines gibt, das betroffene Feld
(„Abschnitt 1: Titel der neuen Aufgabe: …“).

Ein häufiger Grund ist ein **unsichtbares Zeichen im Titel einer neuen Aufgabe**, etwa aus einer
eingefügten Mail- oder Chatzeile (Steuer- und Richtungszeichen, auch ein Tabulator mitten im Titel).
Das Titelfeld weist so einen Titel jetzt schon beim Anlegen ab („Der Titel enthält unsichtbare …“);
tippen Sie den Titel dann einfach neu.

**Diagnose kopieren.** Im Fehlerfall legt „Diagnose kopieren“ einen Textblock in die Zwischenablage:
App-Version, Zeitpunkt, Fehlercode, Meldung, Details, die Phase (Start, Rückkehr, Sekunden, Zahl
früherer Phasen), je Abschnitt die Art (bestehend, neu, Pause) mit den Sekunden, die Summe und ob
der Timer weiterlaufen sollte. Der Block enthält **keine** Titel, Vermerke, Leistungen oder
Call-Nummern; Sie können ihn bedenkenlos weitergeben.

**Protokoll des Dienstes.** Der lokale Dienst schreibt zu jeder abgelehnten Zuordnung dieselben
inhaltsfreien Angaben als Zeile „Inaktivitäts-Zuordnung abgelehnt“ (`idle_resolve_rejected code=…
periods=… phase=… sum=… sections=… fresh=… existing=… resume=…`, dazu je betroffenem Feld eine Zeile
`idle_resolve_field`). Der Dienst kennt heute **keine eigene Protokolldatei**: Die Zeilen gehen an
seine Fehlerausgabe, die die Hülle mit dem Vorsatz `[dienst]` an ihre eigene Fehlerausgabe weiterreicht.
Auf Windows sieht man sie nur, wenn Takt aus einer Eingabeaufforderung gestartet wird. Die
dauerhafte Datei `startup.log` im Datenverzeichnis hält bewusst nur fest, **dass** der Dienst etwas
ausgegeben hat, nicht was.

### Zeitbuchungen ansehen und filtern

Alle Zeitbuchungen lassen sich unter „Buchungen" in einer eigenen Übersicht ansehen und filtern,
unabhängig vom Todo, zu dem sie gehören.

### Die Leistung einer Zeitbuchung eintragen

Jede Zeitbuchung trägt ihr eigenes Textfeld: die Leistung. Anders als der Vermerk am Todo geht
dieser Text beim Export an das Abrechnungstool und landet damit sinngemäß auf der Rechnung des
Kunden. Ein Beispiel für einen passenden Text: „Fehleranalyse im Backend durchgeführt und
API-Response angepasst."

Diese Trennung ist die wichtigste Datenschutzgrenze in Takt, und sie ist deshalb an mehreren
Stellen zugleich abgesichert: Der Vermerk lässt sich als Quelle für eine Exportvorlage gar nicht
erst auswählen (siehe „Welche Feldquellen sich auswählen lassen"), und er wird in keiner
Abfrage mitgeführt, die zum Export führt. Für die tägliche Arbeit reicht ein einfacher Merksatz:
Ein Vermerk bleibt in Takt. Eine Leistung geht zum Kunden.

## Zeiten exportieren

### Wie Buchungen zu Tagesgruppen zusammengefasst werden

Beim Export wird nicht jede einzelne Zeitbuchung für sich behandelt. Alle noch offenen Buchungen
desselben Todos am selben Kalendertag werden zusammengefasst und ergeben genau eine Zeile in der
Exportdatei, eine Tagesgruppe. Maßgeblich für den Tag ist der Zeitpunkt, an dem der Timer
**gestartet** wurde, nicht der Zeitpunkt, an dem er gestoppt wurde. Eine Buchung, die um 23:40
beginnt und um 00:20 endet, zählt deshalb vollständig zum Starttag und wird nicht auf zwei Tage
aufgeteilt.

Ein Beispiel: Drei Buchungen auf demselben Todo am selben Tag mit 10, 20 und 5 Minuten Dauer
ergeben zusammen 35 Minuten und damit eine einzige Exportzeile mit 0,75 Stunden, nicht drei Zeilen
mit je 0,25 Stunden.

**Rundung.** Die Summe einer Tagesgruppe wird für den Export auf die nächste Viertelstunde
aufgerundet: 1,00 = 60 Minuten, 0,75 = 45 Minuten, 0,50 = 30 Minuten, 0,25 = 15 Minuten. Der
kleinste exportierbare Wert ist 0,25. Das bedeutet: Eine Minute, drei Minuten, sieben Minuten
dreißig Sekunden und fünfzehn Minuten ergeben alle 0,25, während sechzehn Minuten bereits 0,50
ergeben. Aufgerundet wird die **Summe der Tagesgruppe**, nicht jede einzelne Buchung für sich.

### Wie die Leistung einer Tagesgruppe zustande kommt

Da eine Tagesgruppe mehrere Buchungen zu einer Zeile zusammenfasst, braucht auch die Leistung
einen Weg, aus mehreren Texten einen zu machen. Die Leistungstexte der enthaltenen Buchungen werden
nach ihrer Startzeit sortiert, an den Rändern getrimmt und mit einem Semikolon verbunden. Ein
Text „Analyse gemacht" und ein zweiter „Test" werden so zu „Analyse gemacht; Test". Die einzelnen
Texte selbst werden dabei nicht verändert, auch nicht, wenn einer von ihnen bereits ein Semikolon
enthält. Buchungen ohne eigenen Leistungstext tragen nichts zu diesem verbundenen Text bei, statt
eine leere Stelle zu hinterlassen.

### Exportstatus erkennen

Jede Zeitbuchung ist zu jedem Zeitpunkt eindeutig **offen** oder **exportiert**, nie beides und nie
keins von beiden. Diese Unterscheidung ist überall sichtbar, wo Buchungen erscheinen, mit klar
unterscheidbarer Kennzeichnung.

Auf dem Bildschirm zeigt Takt vier Anzeigen dazu, obwohl es dahinter nur zwei tatsächliche Werte
gibt:

- **Offen** — noch nicht exportiert.
- **Exportiert** — bereits in einer Exportdatei enthalten.
- **Erneut offen** — eine Buchung, die offen ist, aber schon einmal exportiert war, weil ihr
  Exportstatus zurückgesetzt wurde (siehe unten). Das ist keine dritte Möglichkeit neben offen
  und exportiert, sondern eine zusätzliche Eigenschaft einer offenen Buchung: Sie zählt in jedem
  Filter und in jedem künftigen Export ganz normal als offen.
- **Nicht abgerechnet** — eine Buchung, die als „exportiert" geführt wird, obwohl sie nie in einer
  Exportdatei stand, weil jemand ausdrücklich entschieden hat, diese Zeit nicht abzurechnen (siehe
  „Zeit ausbuchen, ohne sie abzurechnen"). Auch das ist kein dritter Wert, sondern eine besondere
  Erscheinungsform von „exportiert".

Diese Unterscheidung ist wichtig, weil sie sich unmittelbar auf die Abrechnung auswirkt: Kein
Filter, keine Abfrage und keine Exportauswahl in Takt kennt mehr als die zwei tatsächlichen Werte.
Eine Buchung, deren Exportstatus zurückgesetzt wurde, geht beim nächsten Export ganz normal wieder
mit, egal ob sie als „Erneut offen" gekennzeichnet ist.

### Die Export-Vorschau: Tagesgruppen ansehen und aufklappen

Die Export-Ansicht zeigt vor dem eigentlichen Lauf eine Vorschau, gegliedert nach Tagesgruppen und
nicht nach Einzelbuchungen, denn genau eine Tagesgruppe ergibt später eine Zeile in der
Exportdatei. Jede Gruppe zeigt das zugehörige Todo, den Kalendertag, die bereits gerundete Zeit und
die zusammengeführte Leistung.

Jede Gruppe lässt sich aufklappen. Darunter erscheinen die einzelnen Buchungen mit ihrer
tatsächlichen, ungerundeten Dauer und ihrem eigenen Leistungstext. Einzelne Buchungen lassen sich
dort auch abwählen; die gerundete Zeit der Gruppe wird dann sofort neu berechnet. Nimmt man aus
einer Gruppe mit 10, 20 und 5 Minuten die mittlere Buchung heraus, fällt die gerundete Zeit von
0,75 auf 0,50, sofort sichtbar, ohne dass man dafür rechnen müsste.

### Eine Tagesgruppe ohne Leistung

Eine Tagesgruppe, deren enthaltene Buchungen alle ohne Leistungstext sind, lässt sich nicht
exportieren, weil das Abrechnungstool keine leere Notiz annimmt. Die Vorschau kennzeichnet eine
solche Gruppe und bietet an, die fehlende Leistung direkt dort nachzutragen.

Wichtig: Dieser eine Umstand hält den restlichen Export nicht auf. Alle übrigen Gruppen werden
ganz normal exportiert; nur die betroffene Gruppe bleibt offen und erscheint beim nächsten Export
wieder, bis für sie eine Leistung eingetragen wurde.

### Einen Export durchführen

Ein Export schreibt eine JSON-Datei in den eingestellten Exportordner. Der Vorgang läuft entweder
vollständig durch oder gar nicht: Entweder wird die Datei geschrieben und alle enthaltenen
Buchungen werden gleichzeitig als exportiert markiert, oder es passiert überhaupt nichts. Es gibt
keinen Zwischenzustand, in dem eine Datei existiert, ohne dass die zugehörigen Buchungen als
exportiert gelten, oder umgekehrt.

Beim ersten Export in einen neu gewählten Ordner zeigt der Bestätigungsdialog zusätzlich den Pfad
sowie den Hinweis, dass die Exportdatei lesbare Kundennotizen enthält, und verlangt ein
ausdrückliches Häkchen dafür. Bei jedem Export nennt der Dialog außerdem die Zahl der Buchungen,
die Zahl der entstehenden Exportzeilen und die Gesamtstunden, damit man vor einem Vorgang, der sich
nicht rückgängig machen lässt, sieht, worauf man sich einlässt.

### Exportvorlagen anlegen und bearbeiten

Die Struktur der Exportdatei ist nicht fest vorgegeben, sondern über Exportvorlagen einstellbar.
Eine Exportvorlage ist eine geordnete Liste von Feldern; jedes Feld hat einen frei wählbaren Namen
im JSON, eine Quelle, aus der sein Wert stammt, eine Transformation, die auf den Wert angewendet
wird, sowie optional eine Bedingung, unter der das Feld überhaupt erscheint.

Die mitgelieferte Standardvorlage bildet genau das ab, was Abschnitt 8 der Spezifikation verlangt:
die Felder `Call`, `Zeit`, `Notiz` (als Base64) und `WindowsUser`. Sie lässt sich nicht löschen,
aber kopieren, um eine eigene Fassung daraus abzuleiten. Der Vorlageneditor zeigt eine
Live-Vorschau, die sich bei jeder Änderung an der Vorlage sofort aktualisiert und dabei
tatsächlich offene Buchungen verwendet, nicht erfundene Beispieldaten. Dieselbe Vorschau, die hier
erscheint, erzeugt später auch die tatsächliche Exportdatei; es gibt also keine zweite
Berechnungsweise, die zu einem abweichenden Ergebnis kommen könnte.

### Welche Feldquellen sich auswählen lassen

Für jedes Feld einer Exportvorlage lässt sich die Quelle nicht frei eintippen, sondern nur aus
einer festen, geschlossenen Liste wählen. Der Grund dafür ist derselbe wie bei der Notiz-Trennung:
Ein frei eingebbarer Pfad wäre ein Leseweg auf praktisch alles, und jedes künftig hinzugefügte
Feld wäre darüber automatisch exportierbar, auch solche, die niemand exportieren wollte.

Seit die Tagesgruppe und nicht die Einzelbuchung die Exportzeile bildet, beziehen sich die Quellen
konsequent auf die Tagesgruppe: Es gibt zum Beispiel eine Quelle für die gerundete Zeit der Gruppe
und eine für ihre zusammengeführte Leistung, aber keine Quelle mehr für die Dauer oder die
Leistung einer einzelnen Buchung. Der persönliche Vermerk eines Todos taucht in dieser Liste nicht
auf. Das ist keine Lücke, sondern Absicht: Er lässt sich als Exportfeld gar nicht erst auswählen,
egal welche Vorlage man anlegt.

### Den Exportordner festlegen

In den Einstellungen legt man fest, in welchen Ordner Takt seine Exportdateien schreibt. Eine
Vorgabe gibt es nicht: Solange kein Ordner gewählt ist, bricht ein Export mit dem Hinweis „Es ist kein
Exportordner eingestellt“ ab. Takt warnt bei der Wahl vor Orten, die unter OneDrive umgeleitet oder
synchronisiert sein können (zum Beispiel Desktop oder Dokumente). Die Wahl lässt sich jederzeit ändern.
Nicht zu verwechseln mit dem Datenordner von Takt (Windows: `%LOCALAPPDATA%\SuperTakt\Daten\`,
sonst `~/.local/share/supertakt/`): Dort liegt die Datenbank, nicht der Export.

**Warum Takt vor manchen Orten warnt.** Vor jedem Export prüft Takt den eingestellten Ordner
erneut: ob er existiert, ob er tatsächlich ein Ordner ist und ob hineingeschrieben werden darf.
Antwortet der Ordner nicht innerhalb von drei Sekunden, meldet Takt das als „nicht erreichbar" und
nicht als „nicht vorhanden": Das ist kein Beleg dafür, dass es den Ordner nicht gibt, bei einem
Netzlaufwerk fehlt in diesem Fall meist nur gerade die Verbindung.

Dazu kommen Hinweise, die Takt aus der Art des Ordners selbst ableitet, unabhängig vom eingetippten
Pfad: ob es sich um eine Netzfreigabe handelt, ob der Ordner auf einem Netzdateisystem liegt, ob er
zu einem Synchronisierungsdienst wie OneDrive gehört, oder ob er ein Systemverzeichnis ist. Bei
einem Synchronisierungsordner ist der Hinweis ausdrücklich eine Warnung: Die Exportdatei enthält
lesbare Kundennotizen, und über einen solchen Ordner verlässt sie den eigenen Rechner in dem
Moment, in dem sie geschrieben wird. Ein zugeordnetes Netzlaufwerk erkennt Takt dabei grundsätzlich
nicht, weil das Betriebssystem diese Auskunft nicht hergibt; eine leere Liste von Hinweisen
bedeutet deshalb „nichts gefunden", nicht „unbedenklich".

### Warum Base64 keine Verschlüsselung ist

Das Feld `Notiz` wird vor dem Export als Base64 kodiert. Das ist ein reines Kodierverfahren, kein
Schutz: Jeder, der die Exportdatei öffnen kann, kann den Inhalt ohne Weiteres zurückgewinnen und
lesen. Die Exportdatei enthält damit lesbare Kundennotizen in einer Form, die auf den ersten Blick
verschlüsselt wirkt, es aber nicht ist. Wer das für Verschlüsselung hält, geht mit der Datei
womöglich sorgloser um, als es angemessen wäre, etwa indem er sie an einen Ort legt, den mehrere
Personen einsehen können, oder sie unbedacht per E-Mail weiterleitet.

### Den Exportstatus einer Buchung zurücksetzen

Der Exportstatus einer bereits exportierten Buchung lässt sich einzeln zurücksetzen, falls eine
Buchung versehentlich exportiert wurde oder erneut abgerechnet werden muss. Das ist eine bewusste
Handlung: Ein Bestätigungsdialog erklärt, was geschieht, und verlangt in der Regel eine kurze
Begründung, weil die Buchung danach erneut in einen Export gehen kann.

Genau darin liegt das Risiko: Wird dieselbe Zeit ein zweites Mal exportiert, ist das eine
Doppelabrechnung, und sie fällt nicht von selbst auf. Deshalb protokolliert Takt jeden
Statuswechsel einer Buchung, wer ihn vorgenommen hat, wann, und mit welcher Begründung. Über
„Verlauf dieser Buchung" an der einzelnen Zeitbuchung lässt sich diese Geschichte jederzeit
vollständig einsehen, auch für eine ältere Buchung. Ein Exportprotokoll unter „Export" zeigt
zusätzlich alle Vorgänge im Überblick; „Buchungen dieses Laufs" an einem einzelnen Exportlauf
filtert dieses Protokoll auf genau diesen Lauf, allerdings nur über das, was das Protokoll gerade
geladen hat. Bei einem sehr großen oder länger zurückliegenden Lauf ist deshalb der Weg über die
einzelne Buchung der verlässlichere: Er fragt gezielt nach dieser einen Buchung und übersieht
nichts, unabhängig davon, wie viel vom Gesamtprotokoll gerade angezeigt wird.

Eine zurückgesetzte Buchung gilt wieder als offen, nicht als eigener dritter Zustand. In Listen
und Filtern bleibt sie lediglich mit dem Hinweis „Erneut offen" gekennzeichnet, damit erkennbar
bleibt, dass sie schon einmal in einem Export war, siehe „Exportstatus erkennen" oben.

### Zeit ausbuchen, ohne sie abzurechnen

Manchmal soll eine erfasste Zeit gar nicht abgerechnet werden, ohne dass sie je in einem Export
war, etwa eine interne Aufgabe oder ein Kulanzfall. Dafür gibt es einen eigenen Vorgang, „nicht
abrechnen", der die Buchung sperrt wie ein Export, ohne dass dafür eine Datei entsteht. Eine
Begründung ist dabei freiwillig, aber jeder solche Vorgang wird protokolliert. In Listen erscheint
eine so ausgebuchte Zeit mit dem Hinweis „Nicht abgerechnet", damit sie sich von einer tatsächlich
exportierten Buchung unterscheiden lässt, siehe „Exportstatus erkennen".

## Suchen und filtern

Die globale Suche findet Treffer über Todo-Titel, Call-Nummern, den persönlichen Vermerk eines
Todos und die Leistungstexte einzelner Zeitbuchungen. Sie ist damit auch die Antwort auf die Frage
„Wann habe ich zuletzt etwas zu einem bestimmten Thema geschrieben", weil sie auch in dem Text
sucht, der später auf einer Rechnung gestanden hat oder stehen wird.

Von der Suche zu unterscheiden ist der Filter: Während die Suche nach einem eingegebenen Text
sucht, schränkt der Filter eine Liste nach Kriterien wie Pool, Tag oder Status ein, unabhängig von
einem Suchtext.

## Das Outlook-Add-in nutzen

Das Add-in läuft in Outlook und erlaubt es, aus einer geöffneten E-Mail heraus ein Todo anzulegen,
ohne zu Takt zu wechseln. Es spricht dabei ausschließlich mit dem lokalen Dienst auf demselben
Rechner, auf dem auch Takt läuft.

Über das Add-in lässt sich ausschließlich ein neues Todo anlegen. Weder eine Zeitbuchung noch ein
Anhang entstehen von hier aus — dafür wechselt man zu Takt selbst. Der Knopf im Menüband von
Outlook trägt deshalb bewusst die Handlung, die er auslöst: „Todo anlegen".

### Das Add-in einrichten

Das Add-in braucht zwei Angaben, um sich mit Takt zu verbinden: die Adresse des lokalen Dienstes
(in der Regel die Vorgabe `127.0.0.1:17843`, denn der Port ist kein Geheimnis) und ein
Zugangstoken. Dieses Token erzeugt man in Takt selbst, unter Einstellungen, und trägt es
anschließend im Add-in ein. Ein Klick auf „Verbindung prüfen" bestätigt, ob es angenommen wurde.
Schlägt die Prüfung fehl, nennt Takt bewusst nicht, ob das Token fehlte, falsch war oder inzwischen
durch ein neues ersetzt wurde, damit diese Auskunft nicht missbraucht werden kann, um ein gültiges
Token zu erraten.

Das Token wird ausschließlich auf diesem Rechner, in diesem Browserprofil, gespeichert, nicht im
Postfach. Wer Outlook auf mehreren Rechnern nutzt, trägt das Token deshalb auf jedem einzeln ein.

### Das Add-in-Token neu erzeugen

Ein Token lässt sich in Takt jederzeit neu erzeugen, zum Beispiel wenn der Verdacht besteht, dass
es in falsche Hände geraten ist. Der neue Wert wird dabei genau einmal im Klartext angezeigt;
danach lässt er sich nicht erneut abrufen. Die Neuerzeugung macht das bisherige Token im selben
Moment ungültig, also muss das Add-in im Anschluss mit dem neuen Wert erneut verbunden werden,
sonst schlägt jede weitere Anfrage aus dem Add-in fehl.

Das Token gilt je Rechner und Browserprofil, nicht postfachweit. Wer Outlook an mehreren Orten
verwendet, muss das neue Token entsprechend an jedem einzelnen eintragen.

### Ein Todo aus einer E-Mail anlegen

Aus dem Aufgabenbereich des Add-ins heraus lässt sich ein neues Todo anlegen, dem sich Tags
zuweisen und in der bestehenden Ordnerstruktur einordnen lassen, ebenso wie sich Angaben aus der
geöffneten E-Mail übernehmen lassen. Die dazu nötige Tag- und Ordnerstruktur ruft das Add-in beim
Öffnen direkt von Takt ab, sodass sie immer dem aktuellen Stand entspricht.

Beim Anlegen eines neuen Todos lässt sich dort ebenfalls eine Frist setzen. Anders als die
Call-Nummer sucht Takt sie nicht automatisch in der E-Mail: Sie bleibt leer, bis man sie selbst
einträgt. Wie überall in Takt ist sie ein Tag, keine Uhrzeit, und ein leeres Feld bedeutet: keine
Frist.

Der Knopf, der das Todo tatsächlich anlegt, heißt im Aufgabenbereich „Neue Aufgabe anlegen" — ein
zweiter Name für dieselbe Handlung, die auch der Knopf im Menüband von Outlook auslöst, dort unter
„Todo anlegen". Das ist keine Unachtsamkeit, sondern eine bewusste Abweichung: Beide Knöpfe tun
dasselbe, nur mit unterschiedlicher Beschriftung.

### Die Call-Nummer und bereits bestehende Todos

Das Add-in erkennt eine Call-Nummer in der E-Mail über einen regulären Ausdruck, der in den
Add-in-Einstellungen hinterlegt ist, nicht fest im Programm. Existiert bereits ein Todo mit
derselben Call-Nummer, zeigt der Aufgabenbereich eine Warnung: „Zu Call … gibt es bereits ein
Todo." — oder, bei mehreren Treffern, deren Anzahl. Darunter listet Takt die gefundenen Todos mit
ihrem Titel auf; ein bereits erledigtes Todo trägt zusätzlich die Wortmarke „Erledigt".

Diese Liste bietet **keine Handlung** an: kein Buchen, kein Anhängen, kein Zusammenführen. Man
kann von hier aus nur lesen, welche Todos es schon gibt. Wer auf einem dieser Todos weiterarbeiten
will, wechselt dafür zu Takt selbst. Der Abschnitt „Neues Todo" darunter bleibt in jedem Fall
verfügbar: Legt man trotz der Warnung ein neues Todo an, bucht das keine Zeit auf einem der
gefundenen Todos und lässt deren Erledigt-Kennzeichen unberührt.

Findet das Add-in zur erkannten Call-Nummer kein Todo, steht dort stattdessen ein einfacher
Hinweis: „Zu Call … gibt es noch kein Todo."

## Einstellungen im Überblick

Unter „Einstellungen" liegen alle dauerhaften Konfigurationen an einer Stelle: Standard-Tags,
Pools, Exportvorlagen, der Exportordner und der Zugang für das Outlook-Add-in. Zusätzlich zeigt der
Bereich „Arbeitsplatz", unter welchem Windows-Benutzernamen künftige Exporte abgerechnet werden. Der
Bereich „Daten" fasst alles zusammen, was Ihren Bestand betrifft, und zwar in dieser Reihenfolge:
Verschlüsselung der Daten, Datenordner (hier steht, wo SuperTakt seine Datenbank auf diesem Rechner
ablegt), Automatische Sicherungen, SuperTakt-Datensicherung (Archiv herunterladen und
wiederherstellen) sowie die Importe aus Todoist und Super Productivity. Abrechnungsname und Datenordner
kommen unmittelbar vom Dienst und lassen sich nur ansehen, nicht ändern. Jede dieser Karten hat
höchstens eine Hauptaktion, und zwar im Kartenkopf rechts („Jetzt sichern", „Sicherung herunterladen",
„Wiederherstellungsschlüssel anzeigen", sobald er fällig ist); folgenreiche Aktionen wie das
Wiederherstellen stehen darunter als gewöhnliche Knöpfe und verlangen weiterhin Bestätigung.

## Verschlüsselung Ihrer Daten

SuperTakt speichert Datenbank, Sicherungen, Anhänge und Zugangsdaten **nur verschlüsselt** auf Ihrem Rechner. Unter Windows
schützt das Windows-Konto den Schlüssel; zusätzlich können Sie unter „Einstellungen → Daten → Verschlüsselung der Daten“ ein
**Passwort** setzen (mindestens 8 Zeichen). Mit Passwort fragt SuperTakt beim Start danach.

**Wiederherstellungsschlüssel.** Beim ersten Start nach dem Einrichten oder der Umstellung zeigt SuperTakt einen
Wiederherstellungsschlüssel. Schreiben Sie ihn auf oder drucken Sie ihn und bewahren Sie ihn **getrennt vom Rechner** auf. Er
öffnet Ihre Daten, wenn das Passwort vergessen ist oder das Windows-Konto gewechselt wurde, und er öffnet Datensicherungen auf einem
anderen Rechner (Feld „Wiederherstellungsschlüssel“ bei „Sicherung wiederherstellen“). Erst nach dem Haken „Ich habe den
Schlüssel abgelegt“ gilt er als bestätigt. Lässt sich das Drucken nicht starten, sagt der Dialog das;
kopieren Sie den Schlüssel dann oder schreiben Sie ihn ab. Bleibt die Meldung aus, prüfen Sie trotzdem,
ob wirklich ein Ausdruck vorliegt. **Gehen Passwort, Windows-Konto und dieser Schlüssel verloren, sind die Daten nicht mehr
lesbar** — niemand kann sie wiederherstellen.

**Was Verschlüsselung nicht leistet.** Beim Umstellen alter Daten überschreibt SuperTakt die Klartext-Reste nach bestem Bemühen.
Auf SSDs und durch Schattenkopien kann Klartext trotzdem übrig bleiben. Schalten Sie deshalb **BitLocker** für das Laufwerk ein.
Exportdateien für die Abrechnung bleiben unverschlüsselt. Wenn Sie eine aus Outlook übernommene Dateianlage öffnen,
erstellt SuperTakt eine lesbare temporäre Kopie, damit Ihre Standardanwendung sie öffnen kann; sie wird beim Beenden und
beim nächsten Start entfernt. Der Datenordner heißt jetzt `SuperTakt` (früher `Takt`); der alte Ordner
wird nach erfolgreicher Übernahme entfernt. Gelingt die Übernahme nicht, bleibt der alte Ordner unverändert und SuperTakt meldet das.

Mehr dazu: [verschluesselung.md](verschluesselung.md).

## Automatische Sicherungen

SuperTakt legt von sich aus **verschlüsselte Sicherungen** an, damit Ihre Daten nicht auf einmal verschwinden. Eine Sicherung ist
dasselbe verschlüsselte Archiv wie „Sicherung herunterladen“ (siehe unten) — keine Kopie der laufenden Datenbankdatei.

**Wann gesichert wird.** Beim ersten Start jedes Kalendertags (war SuperTakt an einem Tag nicht geöffnet, wird beim nächsten Start
nachgeholt), beim Beenden — über „SuperTakt beenden“, das Menü oder das Kreuz im Fenster; alle drei gehen denselben Weg (SuperTakt wartet dafür
höchstens drei Sekunden und lässt das Beenden nie hängen; antwortet die Oberfläche nicht, beendet die Anwendung nach wenigen
Sekunden von selbst), vor jedem Einspielen einer Sicherung oder einer Archivdatei und vor jedem Fremdimport, vor der Übernahme Ihrer
Daten aus dem alten Ordner „Takt“ (den alten Ordner entfernt SuperTakt erst, wenn diese Sicherung gelang; scheitert sie, bleibt er
stehen und der nächste Start versucht es wieder), und von Hand mit „Jetzt sichern“. Dateien werden nie überschrieben: Entsteht in
derselben Sekunde eine zweite Sicherung, bekommt sie den Namen der nächsten Sekunde.

**Wo sie liegen.** Im Unterordner `Sicherungen` Ihres Datenordners, unter Windows
`%LOCALAPPDATA%\SuperTakt\Daten\Sicherungen`. Jede Datei heißt `SuperTakt-Sicherung-<Datum>T<Uhrzeit>Z.json` (Zeit in UTC, alphabetisch
= zeitlich sortiert). SuperTakt benennt bestehende Sicherungen nie um und verändert sie nie; es legt nur neue an und löscht alte nach der
Aufbewahrung.

**Geprüft.** Jede Sicherung wird atomar geschrieben (erst eine temporäre Datei, dann umbenannt) und danach erneut geöffnet,
entschlüsselt und gelesen; die Zeilenzahlen müssen mit dem Bestand übereinstimmen. Nur dann zählt sie als gelungen. Unter
„Einstellungen → Daten → Automatische Sicherungen“ steht der Zeitpunkt der **letzten geprüften Sicherung** je Ort. Eine deutliche
Warnung erscheint, wenn die letzte Sicherung fehlschlug, nie eine gelang oder länger als die eingestellte Frist (Vorgabe 3 Tage) keine
gelang. Fehlermeldungen nennen weder Pfade noch Schlüssel.

**Aufbewahrung.** Vorgabe: 7 tägliche, 4 wöchentliche, 12 monatliche Sicherungen (je Tag, Woche und Monat bleibt die jüngste); alle drei
Zahlen und die Warnfrist sind einstellbar. Die jüngste Sicherung wird nie gelöscht, und SuperTakt löscht nur Dateien, die an Namen
**und** Inhalt eindeutig von ihm stammen — nie eine fremde Datei im Ordner.

### Beim Start einer neuen Fassung (Upgrade)

Sie müssen nur die neue Fassung starten. Muss sie Ihre Daten auf ihren Stand bringen, geschieht das von selbst:

1. SuperTakt legt eine **verschlüsselte Kopie des alten Stands** an, öffnet sie und vergleicht sie mit Ihren Daten. Ohne geprüfte Kopie
   ändert SuperTakt nichts.
2. Dann aktualisiert es die Daten, **ganz oder gar nicht**. Geht dabei etwas schief, stürzt der Rechner ab oder beenden Sie SuperTakt,
   bleiben die Daten auf dem alten Stand. Der nächste Start versucht es erneut.

Solange das läuft, steht im Fenster „Ihre Daten werden für diese Fassung aktualisiert“. Bei großen Beständen kann das dauern.

**Wo die Kopie liegt.** Neben der Datenbank im Datenordner, unter Windows `%LOCALAPPDATA%\SuperTakt\Daten`, mit dem Namen
`takt-vor-migration-<Stand>-<Datum>-<Uhrzeit>.db`. SuperTakt löscht diese Kopien nie und zeigt sie nicht unter „Vorhandene Sicherungen“;
über die Oberfläche lassen sie sich nicht einspielen. Scheitert ein Upgrade mehrmals bei unveränderten Daten, wird dieselbe Kopie
weiterverwendet.

**Zurück zur alten Fassung „Takt“.** Ist der Umstieg von „Takt“ auf SuperTakt gescheitert, können Sie mit „Takt“ weiterarbeiten. Der
nächste Start von SuperTakt übernimmt auch die Einträge, Anhänge und E-Mail-Dateien, die seitdem dazugekommen sind. Gelingt das nicht fehlerfrei, stellt SuperTakt
den vorherigen Stand wieder her und startet nicht. „Takt“ bleibt dabei unverändert, und der nächste Start versucht es neu.

Nach einem **gelungenen** Umstieg gilt das nicht mehr: Wer dann wieder in „Takt“ arbeitet, findet diese Einträge nicht in SuperTakt.
SuperTakt startet mit den eigenen Daten, führt die beiden Bestände nicht zusammen und lässt den alten Ordner unverändert stehen.

**Wenn SuperTakt nicht startet.** Das Fenster nennt die Ursache und die Schritte dazu:

| Ursache | Was zu tun ist |
|---|---|
| Das Upgrade ist gescheitert | Die vorherige Fassung weiter benutzen und die Meldung an die Systembetreuung geben |
| Die Kopie davor ließ sich nicht anlegen | Freien Platz und Schreibrechte prüfen, neu starten |
| Die Daten aus „Takt“ ließen sich nicht fehlerfrei übernehmen | Freien Platz und Schreibrechte prüfen, neu starten; bis dahin die vorherige Fassung weiter benutzen |
| Der Speicherplatz reicht nicht | Platz schaffen, aber nichts aus dem Datenordner löschen; neu starten. Nötig ist etwa das Dreifache der Datenbankgröße |
| Die Daten stammen aus einer neueren Fassung | Die neuere Fassung starten |
| Die Daten sind belegt | Das andere SuperTakt-Fenster schließen, neu starten |
| Daten oder Datenordner lassen sich nicht öffnen | Prüfen, ob der Datenträger erreichbar ist und Ihr Konto zugreifen darf; neu starten |

### Zusätzlicher Ordner (USB-Stick, Netzfreigabe, Cloud-Ordner)

Unter „Zusätzlicher Ordner“ wählen Sie einen beliebigen Ordner, zum Beispiel `D:\Sicherung` oder `\\Server\Freigabe\SuperTakt`. Jede
geprüfte Sicherung wird dorthin kopiert und dort noch einmal geprüft (Größe und Prüfsumme); dort gilt dieselbe Aufbewahrung, ebenfalls nur
für eigene Dateien. Weil die Sicherungen verschlüsselt sind, ist auch ein Cloud-Ordner möglich. Ist der Ordner nicht erreichbar (USB-Stick
abgezogen, kein Netz), erscheint eine Warnung; die Sicherung im Datenordner entsteht trotzdem, und die Kopie wird beim nächsten Lauf
nachgeholt.

### Wiederherstellen

Unter „Vorhandene Sicherungen“ wählen Sie eine Sicherung und „Wiederherstellen“. SuperTakt sichert vorher den **aktuellen Stand** und
ersetzt dann den gesamten Bestand durch die gewählte Sicherung. Gelingt die Sicherung davor nicht, ändert SuperTakt nichts und sagt es;
diese Sicherung lässt sich nicht abschalten, auch nicht beim Wiederherstellen aus einer gewählten Datei. Eine Sicherung von einem anderen Rechner
oder Konto öffnet sich nur mit dem **Wiederherstellungsschlüssel** (siehe „Verschlüsselung Ihrer Daten“). Eine Datei aus einem anderen
Ordner spielen Sie über „Sicherung wiederherstellen“ im Abschnitt darunter ein.

### Außer Haus sichern mit einem externen Werkzeug

Eine Sicherung auf demselben Rechner schützt nicht vor Diebstahl, Brand oder einem defekten Laufwerk. Sichern Sie deshalb den Ordner
`Sicherungen` zusätzlich mit einem Werkzeug Ihrer Wahl **versioniert außer Haus**, zum Beispiel mit der Windows-Sicherung
(„Dateiversionsverlauf“ / Sichern und Wiederherstellen), [Kopia](https://kopia.io) oder [restic](https://restic.net):

1. Als **Quelle** nur den Ordner `%LOCALAPPDATA%\SuperTakt\Daten\Sicherungen` angeben.
2. Als **Ziel** ein Laufwerk oder einen Dienst außerhalb des Hauses/Büros wählen; das Werkzeug verschlüsselt zusätzlich (restic und
   Kopia tun das von sich aus). Die Dateien in `Sicherungen` sind schon verschlüsselt.
3. Täglich oder bei jeder Anmeldung ausführen. Weil SuperTakt Dateien dort nur **hinzufügt oder nach der Aufbewahrung löscht** und nie
   umbenennt oder ändert, arbeiten inkrementelle und versionierte Werkzeuge ohne Besonderheiten.
4. Die Wiederherstellung üben: Eine Sicherung zurückholen und mit „Sicherung wiederherstellen“ einspielen.

**Warnung: nicht `takt.db` oder `takt.db-wal` direkt sichern.** Solange SuperTakt läuft, steht der aktuelle Stand zum Teil in der
Datei `takt.db-wal`; ein Werkzeug, das nur `takt.db` kopiert oder die drei Dateien zu verschiedenen Zeitpunkten liest, erzeugt eine
Kopie, die sich nicht öffnen lässt oder Daten verliert. Die Archive im Ordner `Sicherungen` sind dagegen in sich geschlossen und
konsistent, auch während SuperTakt läuft.

**Ohne Windows-Konto nur mit dem Wiederherstellungsschlüssel.** Die Daten sind an Ihr Windows-Konto gebunden. Auf einem neuen Rechner,
nach Neuinstallation oder unter einem anderen Konto lässt sich eine Sicherung **nur mit dem Wiederherstellungsschlüssel** öffnen.
Bewahren Sie ihn getrennt vom Rechner auf; ohne ihn sind auch die besten Sicherungen unlesbar.

## Daten sichern, wiederherstellen und importieren

Unter „Einstellungen → Daten“ liegen drei voneinander getrennte Wege:

- **Sicherung herunterladen** erzeugt ein formatiertes JSON-Archiv. Es enthält den vollständigen
  fachlichen Bestand einschließlich Vermerken, Checklisten, Bildkopien, Zeitbuchungen, Regeln,
  Exporteinstellungen und Protokollen. Die Datei trägt die Formatkennung
  `de.supertakt.data-archive` und eine Schemafassung, damit spätere Takt-Fassungen sie eindeutig
  erkennen können. Die Datei ist verschlüsselt (JSON-Umschlag mit verschlüsseltem Inhalt); Zugangstoken werden nicht mitgesichert.
- **Sicherung wiederherstellen** ersetzt den aktuellen Bestand vollständig. Takt verlangt vorher
  eine ausdrückliche Bestätigung. Für eine Migration oder Wiederherstellung sollte deshalb zuerst
  eine aktuelle Sicherung heruntergeladen werden. Seit REQ-028 legt SuperTakt vor jedem Einspielen (auch vor Todoist- und Super-Productivity-Importen)
  selbst eine Sicherung des aktuellen Stands an; scheitert sie, ändert sich nichts.
- **Todoist** und **Super Productivity** ergänzen den vorhandenen Bestand. Jeder Import bekommt
  einen eigenen Ordner; Projekte werden als Pools und Projekt-Tags abgebildet, Bereiche, Labels
  und Prioritäten als getrennt gruppierte Tags. Eine Unteraufgabenbeziehung oder andere Metadaten,
  für die Takt kein eigenes Feld hat, bleiben im Vermerk der Aufgabe nachvollziehbar.

Für Todoist wird das heruntergeladene Backup zuerst entpackt; anschließend lassen sich alle darin
enthaltenen CSV-Projektdateien gemeinsam auswählen. Todoists CSV-Sicherung enthält nach Vorgabe
von Todoist keine erledigten Aufgaben. Für Super Productivity wird die JSON-Datensicherung direkt
ausgewählt.

## Nach neuen Fassungen von Takt suchen

Beim Start und danach in regelmäßigen Abständen prüft Takt, ob auf der offiziellen GitHub-Seite
eine neuere Fassung veröffentlicht wurde. Das ist die einzige Verbindung, die Takt von sich aus
nach außen aufbaut — abgesehen davon läuft alles ausschließlich auf dem eigenen Rechner. Die
Prüfung fragt lediglich, ob es etwas Neueres gibt, und liest die Antwort; sie überträgt nichts über
Sie, Ihren Datenbestand oder Ihre Nutzung von Takt.

Findet Takt eine neuere Fassung, öffnet sich ein Dialog mit der installierten und der verfügbaren
Fassung sowie einem Verweis auf die zugehörige Release-Seite. Zwei Antworten stehen gleichwertig
zur Wahl, keine ist vorausgewählt:

- **Installieren** öffnet die Release-Seite dieser Fassung im Browser. Mehr geschieht nicht:
  **Takt lädt zu keinem Zeitpunkt selbst etwas herunter und installiert zu keinem Zeitpunkt
  etwas.** Herunterladen und Installieren sind eigene Schritte, die man auf der Release-Seite
  selbst auslöst.
- **Überspringen** merkt sich genau diese eine Fassung. Für sie erscheint der Hinweis danach nicht
  mehr — eine spätere, noch neuere Fassung meldet sich aber wieder.

Ohne eine der beiden Antworten kehrt der Hinweis beim nächsten Start von Takt zurück. Meldet sich
eine neue Fassung, während Takt schon eine Weile läuft, erscheint zunächst nur eine schmale Leiste
am oberen Rand, die sich ansehen oder wegklicken lässt, ohne mitten in der Arbeit den Fokus aus
einem gerade benutzten Eingabefeld zu nehmen.

Ist GitHub nicht erreichbar oder liefert eine unerwartete Antwort, bleibt dieser eine Versuch ohne
Ergebnis. Auch das bleibt **still**: kein Hinweis, keine Fehlermeldung, kein Zeitstempel „zuletzt
geprüft", keine Schaltfläche „Jetzt prüfen". Startet Takt zum Beispiel ohne Netzverbindung, gibt es
deshalb nicht bis zum nächsten Neustart auf — es versucht die Prüfung von selbst zu einem späteren
Zeitpunkt erneut. Sobald eine Verbindung besteht, meldet sich eine neuere Fassung dann von selbst,
ohne dass dafür jemand etwas tun muss.

Diese Stille ist eine bewusste Entscheidung und keine Lücke: Takt zeigt zu keinem Zeitpunkt an, ob
und wann zuletzt geprüft wurde. Wer wissen möchte, ob eine neue Fassung vorliegt, sieht auf der
offiziellen Release-Seite nach. Der Grund für einen Fehlschlag steht im Protokoll des lokalen
Dienstes, nicht auf dem Bildschirm — ein Problem bei dieser Prüfung soll niemanden bei der
eigentlichen Arbeit aufhalten.

## Was Takt (noch) nicht tut

Ein ehrliches Handbuch nennt auch die Stellen, an denen die Anwendung weniger tut, als man
erwarten könnte. Das gilt aktuell für:

- **Standard-Tags im Anlageformular.** Sie erscheinen dort nicht als vorbelegte Auswahl und lassen
  sich vor dem Speichern auch nicht abwählen. Sie kommen erst nach dem Speichern hinzu; die
  Bestätigung nennt, welche das waren.
- **Die Zielauswahl beim Verschieben eines Tag-Ordners.** Sie schließt nur den Ordner selbst aus,
  nicht seine Unterordner. Ein unzulässiger Zyklus wird zwar zuverlässig abgelehnt, aber erst nach
  der Auswahl, nicht schon in der angebotenen Liste.
- **„Buchungen dieses Laufs" im Exportprotokoll.** Der Knopf filtert das bereits geladene
  Protokoll, nicht den gesamten Datenbestand. Bei einem älteren oder sehr großen Lauf kann das
  bedeuten, dass nicht sofort alle zugehörigen Buchungen sichtbar sind. Der verlässliche Weg für
  eine einzelne Buchung bleibt „Verlauf dieser Buchung" an der Buchung selbst.
- **Die globale Suche.** Sie liefert Treffer aus Todos und aus Zeitbuchungen gemeinsam, ohne sie
  nach Trefferart sichtbar zu gruppieren.
- **Das Outlook-Add-in.** Vermerk und Leistung sind dort zwar inhaltlich sauber getrennt (der
  Vermerk geht auch von dort nie in den Export), aber optisch noch nicht so klar unterschieden wie
  in der Hauptanwendung. Anhänge entstehen über das Add-in absichtlich nicht und sollen es auch
  nicht, siehe „Anhänge an ein Todo hängen".

Keiner dieser Punkte gefährdet die Abrechnung. Sie sind hier aufgeführt, damit niemand ein
Verhalten erwartet, das die Anwendung heute nicht zeigt.

## Begriffe

Siehe `docs/glossar.md` für die vollständige Liste der Begriffe mit ihrer Herkunft und ihrer
technischen Entsprechung.
