/** Auch Eingaben der eigenen Oberfläche müssen die Schemas durchlaufen; ihre Typangaben ersetzen keine Prüfung. */

import { z } from 'zod';

import {
  CHECKLIST_TEXT_MESSAGES,
  checkChecklistText,
  DUE_DATE_MESSAGE,
  FORBIDDEN_NAME_CHARACTER_MESSAGE,
  hasForbiddenNameCharacter,
  isCalendarDay,
  MAX_ATTACHMENT_LINK_BYTES,
  MAX_ATTACHMENT_PATH_BYTES,
  MAX_ATTACHMENT_TITLE_CHARACTERS,
  MAX_CHECKLIST_TEXT_CHARACTERS,
  MAX_NAME_LENGTH,
  MAX_RECURRENCE_INTERVAL,
  RECURRENCE_MESSAGE,
  RECURRENCE_UNITS,
  isRecurrenceRule,
  MAX_TITLE_CHARACTERS,
  isExactTimestamp,
  type TaktFieldError,
} from '@takt/domain';
import { MAX_PAGE_SIZE } from '@takt/storage';

/** A timestamp in the one form the schema accepts, and a real calendar instant (N-3). */
export const timestampSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, 'Erwartet wird YYYY-MM-DDTHH:MM:SSZ.')
  .refine(isExactTimestamp, 'Diesen Zeitpunkt gibt es nicht.');

/** Ein Kalendertag in Ortszeit. */
export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Erwartet wird YYYY-MM-DD.');

/**
 * Eine **Frist** (A-19.1, A-19.6, A-A-19).
 *
 * ---------------------------------------------------------------------------
 * Warum das nicht `daySchema` ist
 * ---------------------------------------------------------------------------
 *
 * `daySchema` prüft die **Form** und wird für Filtergrenzen benutzt
 * (`fromDay`/`toDay`), wo ein Tag, den es nicht gibt, höchstens nichts trifft.
 * Eine Frist wird **angezeigt** und **verglichen**: `2026-02-30` ergäbe in der
 * Rechnung „überfällig / heute / später" ein Datum, das der Kalender nicht
 * kennt, und `0000-01-01` eine Anzeige, die niemand erwartet.
 *
 * Deshalb geht diese Prüfung durch `isCalendarDay` aus `@takt/domain`: Form,
 * Bandbreite des Jahres (1970 bis 2999) und **Existenz** des Tages. Die Regel
 * steht dort und nicht hier — hier steht ihre Bindung an zod, wie bei
 * `titleSchema` und der Zeichenklasse (T-122, E-063 Punkt 5).
 *
 * ---------------------------------------------------------------------------
 * `nullable`, und was das von „fehlt" unterscheidet
 * ---------------------------------------------------------------------------
 *
 * `null` heißt **„Frist entfernen"** (A-19.3). Das Feld wegzulassen heißt
 * „unverändert". Beides ist etwas anderes, und `exactOptionalPropertyTypes`
 * hält es am Übersetzer fest — wer die zwei verwechselt, macht aus einer
 * Löschung ein Weglassen.
 *
 * **Dieselbe Prüfung gilt an der Add-in-Tür** (A-19.21, E-074 Punkt 4). Was
 * dort ankommen darf, ist ein Tag in dieser Form: kein freier Text, keine
 * Uhrzeit, kein Zeitstempel mit Zone, kein aus einem Betreff errechnetes
 * Datum. Der Wert kommt aus einem Feld, das der Benutzer im Aufgabenbereich
 * ausfüllt, und nicht aus einem erkannten Muster im Text.
 */
export const dueDateSchema = z
  .string()
  .refine((value) => isCalendarDay(value), { message: DUE_DATE_MESSAGE })
  .nullable();

/**
 * Eine Kennung.
 *
 * Bewusst nicht `z.uuid()`: Die mitgelieferten Zeilen aus Migration 0002 sind
 * UUIDv7-förmig, künftige Bestände könnten es anders halten, und eine zu enge
 * Prüfung hier wiese gültige Kennungen ab. Was zählt, ist die Länge und dass
 * nichts Unerwartetes durchgeht — die Zuordnung macht die Datenbank.
 */
export const idSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9._:-]+$/);

/**
 * Eine **kommagetrennte** Liste von Kennungen aus der Abfragezeichenkette
 * (R-3 S-2, T-089).
 *
 * Steht hier und nicht je Route, weil es dieselbe Eingabeform an jeder Stelle
 * ist und dieselbe Obergrenze tragen soll. Die Begründung für die Zahl steht
 * an der einzigen heutigen Aufrufstelle (`features/todos/routes.ts`, `idListSchema`);
 * kurz: Fünfzig Kennungen liegen über jedem Arbeitsablauf und weit unter der
 * Schwelle, an der die Abfrage teuer wird — gemessen 8,4 Sekunden bei 200 und
 * ein `500` aus `SQLITE_MAX_EXPR_DEPTH` bei 1 000.
 *
 * `z.preprocess` und nicht `.transform` hinter dem Schema: Die Zerlegung muss
 * **vor** der Prüfung geschehen, sonst prüfte `idSchema` die ganze Zeichenkette
 * samt Kommas und wiese jede Liste mit mehr als einem Eintrag ab. Fehlt der
 * Wert, bleibt er `undefined` und das Feld gilt als nicht gesetzt — eine
 * fehlende Angabe ist kein leerer Filter.
 */
export const commaSeparatedIds = z.preprocess(
  (value) => (typeof value === 'string' ? value.split(',') : value),
  z.array(idSchema).min(1).max(50),
);

/**
 * „Ein Name ohne Steuer- und Richtungszeichen" — die Prüfung, die
 * {@link titleSchema} und {@link nameSchema} teilen (R-3a H-2, E-063).
 *
 * ---------------------------------------------------------------------------
 * Die Klasse steht nicht hier, sondern in `@takt/domain`
 * ---------------------------------------------------------------------------
 *
 * Bis T-122 stand sie in dieser Datei, und das Add-in hielt eine Abschrift.
 * T-117 hat die hiesige Fassung um die drei Richtungsmarken erweitert
 * (`U+061C`, `U+200E`, `U+200F`), die Abschrift zog nicht nach, und die
 * Sackgasse aus T-114 stand für drei Zeichen wieder offen: Ein Titelvorschlag
 * aus einem Betreff mit einer dieser Marken lief hier in ein 422, an einem
 * Feld, an dem nichts Falsches zu sehen war (T-119, E-063 Punkt 4).
 *
 * Seither ist `packages/domain/src/characters.ts` die maßgebliche Fassung —
 * die Zeichen, die Begründung für jede der drei Bauarten und die Meldung. Dort
 * steht auch, was ausdrücklich **erlaubt** bleibt (`U+200B`–`U+200D`, das ZWJ
 * hält zusammengesetzte Emoji zusammen). Diese Datei liest sie und schreibt sie
 * nicht ab.
 *
 * **Was hier bleibt, ist die Bindung an zod.** Sie ist eine Eigenschaft der
 * Tür und keine der Regel: Die Domäne kennt kein HTTP und kein zod (E-001).
 *
 * Eine Funktion und kein zweimal geschriebenes `.refine(...)`: Zwei Abschriften
 * derselben Regel sind zwei Gelegenheiten, sie verschieden zu ändern, und der
 * Titel eines Todos ist so sichtbar wie der Name eines Pools.
 *
 * ---------------------------------------------------------------------------
 * Warum die Tür abweist und nicht bereinigt (E-063 Punkt 3)
 * ---------------------------------------------------------------------------
 *
 * Ein stilles Entfernen änderte den Namen, den der Benutzer eingegeben hat,
 * und er erführe es nicht — er sähe seinen Namen ohne die Zeichen und hielte
 * die Eingabe für angekommen. Eine Abweisung sagt, was los ist, an dem Feld,
 * in dem es passiert ist (`toFieldErrors` setzt den Pfad). Was der Benutzer
 * **nicht** selbst geschrieben hat — ein Vorschlag aus einer fremden E-Mail,
 * eine Anzeige —, darf die Anwendung glattziehen; dafür gibt es in derselben
 * Domänendatei `dropHiddenCharacters` und `visibleText`.
 *
 * **Der Wert steht nicht in der Meldung.** Er stammt möglicherweise aus einer
 * fremden E-Mail (B-4.3 Punkt 5) — und ein Text, der ein solches Zeichen
 * wörtlich wiedergibt, richtet in der Fehlermeldung genau den Schaden an, den
 * er verhindern soll.
 *
 * Leerzeichen und Tabulator sind zwei verschiedene Fälle: `U+0020` darf in
 * einem Namen stehen und ist nicht erfasst, `U+0009` gehört zu C0 und wird
 * abgewiesen. `.trim()` läuft davor und nimmt ihn am Rand ohnehin weg;
 * abgewiesen wird er in der Mitte.
 *
 * ---------------------------------------------------------------------------
 * Was das für den Altbestand heißt
 * ---------------------------------------------------------------------------
 *
 * Die Prüfung sitzt am **Eingang** und nicht am Bestand. Ein Name, der vor
 * dieser Prüfung angelegt wurde, bleibt lesbar und löschbar — aber ein `PATCH`,
 * der ihn **unverändert** zurückschickt, wird mit 422 abgewiesen, und der
 * Benutzer sieht seinen eigenen, ungeänderten Namen als unzulässige Eingabe.
 * Jede Erweiterung der Zeichenklasse vergrößert diesen Altbestand; die Marken
 * taten es mit T-117.
 *
 * Das wird **genannt und nicht still migriert** (T-101 Annahme 6, R3). Eine
 * Migration, die vorhandene Namen umschreibt, wäre dieselbe stille Änderung der
 * Benutzereingabe, die diese Prüfung an ihrem eigenen Eingang ablehnt — nur
 * ohne jemanden, dem man es sagen könnte. Bekannt ist kein solcher Bestand
 * (`tests/fixtures/**` trägt keinen), und der Weg heraus ist derselbe wie für
 * jeden anderen unerwünschten Namen: ihn ändern.
 *
 * ---------------------------------------------------------------------------
 * Dieselbe Klasse an der zweiten Grenze
 * ---------------------------------------------------------------------------
 *
 * `access/session-secret.ts` prüft den Windows-Benutzernamen seit T-122 gegen
 * **dieselbe** Funktion. Bis dahin prüfte er enger (C0 und DEL, ohne C1 und
 * ohne die Richtungszeichen), und der Name geht unverändert als `WindowsUser`
 * in die Exportdatei (A-8.5, E-010). Es sind zwei Grenzen — hier eine Anfrage,
 * dort die `stdin`-Zeile der Hülle —, aber eine Regel.
 */
const withoutControlCharacters = <T extends z.ZodType<string>>(schema: T) =>
  schema.refine((value) => !hasForbiddenNameCharacter(value), {
    message: FORBIDDEN_NAME_CHARACTER_MESSAGE,
  });

/**
 * Die beiden Deckel stehen **nicht** hier, sondern in `@takt/domain` (T-128).
 *
 * Bis T-128 stand in dieser Zeile `.max(500)` und in
 * `apps/outlook-addin/src/office/mail.ts` `MAX_TITLE_CHARACTERS = 500` — zwei
 * Zahlen für einen Sachverhalt. Sie wurden zwar gegeneinander gehalten
 * (`proof:addin` Abschnitt 16), aber ein Vergleich zweier Fassungen wird erst
 * rot, wenn die Doppelung schon falsch ist (E-063 Punkt 5). Vor T-114 war sie
 * es: Das Add-in kürzte auf 512, die Tür nahm 500, und der Benutzer bekam für
 * einen Vorschlag, den er nicht geschrieben hatte, ein 422.
 *
 * Die 200 war derselbe Fall, nur unbemerkt: `MAX_NAME_LENGTH` in
 * `packages/domain/src/tag-name.ts` trug seit jeher den Kommentar „dieselbe
 * Zahl wie `nameSchema` im Dienst" — eine Verabredung, die niemand erzwang.
 * Jetzt ist es dieselbe Zahl, weil es dieselbe Zahl **ist**.
 *
 * Die Zählweise ist die von zod, also UTF-16-Einheiten. Die Begründung, warum
 * das die vorsichtigere von zwei Zählweisen ist, steht an der Konstanten.
 */
export const titleSchema = withoutControlCharacters(
  z.string().trim().min(1).max(MAX_TITLE_CHARACTERS),
);
export const nameSchema = withoutControlCharacters(
  z.string().trim().min(1).max(MAX_NAME_LENGTH),
);
/** The rule is the domain's; `meta` only repeats its limits for the OpenAPI comparison. */
export const checklistTextSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const checked = checkChecklistText(value);
    if (!checked.ok) ctx.addIssue({ code: 'custom', message: CHECKLIST_TEXT_MESSAGES[checked.reason] });
  })
  .meta({ minLength: 1, maxLength: MAX_CHECKLIST_TEXT_CHARACTERS });
/** The repetition of a todo (A-2.8). Whether it fits the due date is decided in the use case. */
export const recurrenceSchema = z
  .object({
    interval: z.number().int().min(1).max(MAX_RECURRENCE_INTERVAL),
    unit: z.enum(RECURRENCE_UNITS),
    weekdays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
  })
  .strict()
  .refine(isRecurrenceRule, { message: RECURRENCE_MESSAGE });
/** Leistung und Vermerk. 1 MB Rumpfgrenze steht davor (B-1.7). */
export const textSchema = z.string().max(20_000);

/**
 * Die Bezeichnung eines Anhangs (A-19.10). **Freiwillig** — fehlt sie, steht
 * am Anhang etwas Lesbares aus Adresse beziehungsweise Pfad (A-19.12), und das
 * rechnet `attachmentLabel` in der Domäne.
 *
 * Dieselbe Zeichenklasse wie jede andere Tür (A-A-14): Steuer- und
 * Richtungszeichen werden abgewiesen. Der Titel steht in der Rückfrage vor dem
 * Öffnen einer Datei (A-A-6) — ein `U+202E` darin drehte genau den Satz um,
 * der den Benutzer warnen soll.
 *
 * Ein Titel aus lauter Leerzeichen zählt als **fehlend**: `.trim()` läuft
 * davor, und die Domäne behandelt `''` wie `null`.
 */
export const attachmentTitleSchema = withoutControlCharacters(
  z.string().trim().max(MAX_ATTACHMENT_TITLE_CHARACTERS),
);

/**
 * Die **Adresse** eines Verweis-Anhangs (A-19.10, A-A-2, A-A-14).
 *
 * Was hier steht, ist ausschließlich ein **Deckel und die Zeichenklasse**. Die
 * eigentliche Prüfung — Zerlegen, Positivliste `http`/`https`, Wirt vorhanden,
 * keine Zugangsdaten — und die **Normalisierung** stehen an genau einer Stelle
 * in `packages/domain/src/attachment.ts` (A-A-13) und laufen im
 * Anwendungsfall. Sie hier zu wiederholen wäre die zweite Fassung derselben
 * Regel, und der Zerleger normalisiert: Zwei Fassungen ergäben zwei
 * Normalformen, und die eine würde angezeigt, die andere geöffnet (A-A-3).
 *
 * Die Länge steht in **Zeichen** und die Domäne zählt **Bytes**; dieser Deckel
 * ist damit der weitere von beiden und genau das, was er sein soll — ein Halt
 * gegen einen Rumpf, den niemand tippt, und keine zweite Meinung.
 */
export const attachmentUrlSchema = withoutControlCharacters(
  z.string().trim().min(1).max(MAX_ATTACHMENT_LINK_BYTES),
);

/**
 * Der **Pfad** eines Datei-Anhangs (A-19.10, A-A-4, A-A-14).
 *
 * **Kein `.trim()`.** Das ist der Unterschied zu jeder anderen Zeichenkette an
 * dieser Tür, und er ist Absicht: Geprüft werden muß der Wert, der
 * **gespeichert** wird (dieselbe Regel wie im Add-in-Zweig,
 * `routes/addin/index.ts`). Ein Pfad darf am Rand ein Leerzeichen tragen —
 * unter Windows sogar in einem Ordnernamen —, und ihn stillschweigend zu
 * beschneiden hieße, einen anderen Pfad zu speichern als den, den der
 * Dateiauswahldialog geliefert hat.
 *
 * Die eigentliche Prüfung — absolut, kein UNC, keine der fünf Umleitungen —
 * steht in `packages/domain/src/attachment.ts` und läuft im Anwendungsfall.
 */
export const attachmentPathSchema = withoutControlCharacters(
  z.string().min(1).max(MAX_ATTACHMENT_PATH_BYTES),
);
export const colorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Erwartet wird eine Farbe der Form #rrggbb.')
  .nullable();
/**
 * Farbe eines Tags (REQ-039, T5): ein Paletten-Schlüssel, `null` oder — von einem älteren Client — ein
 * beliebiger kurzer Text. Letzterer wird **nicht abgewiesen**, sondern im Speicher nach der Abbildungsregel
 * (`readLegacyTagColor`) auf einen Schlüssel gebracht: Ein Anlegen, das vorher ging, darf nicht scheitern.
 * Die Länge ist begrenzt, damit das Feld kein Ablageort für beliebige Texte wird.
 */
export const tagColorSchema = z.string().max(64).nullable();

/**
 * Eine **Teiländerung** aus einem geprüften Rumpf (T-089).
 *
 * ---------------------------------------------------------------------------
 * Wozu
 * ---------------------------------------------------------------------------
 *
 * `exactOptionalPropertyTypes` unterscheidet „das Feld fehlt" von „das Feld ist
 * `undefined`" — und diese Unterscheidung ist in Takt gewollt (siehe
 * `tsconfig.base.json`: eine offene Leistung ist etwas anderes als eine leere).
 * Zod liefert für `.optional()` aber das zweite: `{ name: string | undefined }`,
 * mit dem Schlüssel. Ein Rumpf, der so weitergereicht wird, passt deshalb auf
 * kein `Partial<…>` dieses Bestands.
 *
 * Die naheliegende Antwort war bisher `parsed.data as never` — eine Zusicherung,
 * die nicht die Optionalität glättet, sondern **jede** Prüfung abschaltet
 * (`never` ist an alles zuweisbar). Die zweitnaheliegende ist eine Zeile je
 * Feld (`...(x === undefined ? {} : { x })`), und die ist die Falle aus R-1:
 * Ein neues Feld, das dort vergessen wird, verschwindet **still**.
 *
 * Diese Funktion tut das eine, was nötig ist: Sie lässt Schlüssel mit dem Wert
 * `undefined` weg. Der Rest geht durch, wie er dasteht — auch ein Feld, das es
 * gestern noch nicht gab.
 *
 * ---------------------------------------------------------------------------
 * Die eine Zusicherung darin, und warum sie hier vertretbar ist
 * ---------------------------------------------------------------------------
 *
 * Der Rückgabetyp lässt sich nicht ohne `as` erzeugen: Für `tsc` ist der Aufbau
 * eines Objekts in einer Schleife eine Zuweisung an `Record<string, unknown>`.
 * Die Zusicherung steht deshalb **hier**, an einer Stelle, deren ganzer Inhalt
 * fünf Zeilen sind, statt an jedem Aufrufer. Sie behauptet genau das, was die
 * Schleife tut, und nicht mehr: dieselben Schlüssel, dieselben Werte, ohne die
 * `undefined`.
 *
 * `null` bleibt erhalten. Es ist ein Wert und heißt „setze auf leer" — wer es
 * mit „nicht genannt" verwechselt, macht aus einer Löschung ein Weglassen.
 */
export function patchOf<T extends object>(value: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  const patch: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) patch[key] = entry;
  }
  return patch as { [K in keyof T]?: Exclude<T[K], undefined> };
}

/**
 * Fortsetzungsmarke und Seitengröße.
 *
 * Die Obergrenze ist `MAX_PAGE_SIZE` aus `@takt/storage` und nicht eine 200,
 * die zufällig dieselbe ist (T-128). Dort steht sie neben `pageSize()`, das
 * jede größere Angabe ohnehin auf sie herunterzieht; stünde sie hier ein
 * zweites Mal, könnte die Tür eines Tages mehr annehmen, als der Adapter
 * liefert — und die Anfrage bekäme klaglos weniger Zeilen, als sie erbeten hat.
 *
 * Die 512 der Marke ist keine solche Zahl. Sie ist kein zweiter Ausdruck einer
 * Regel, die anderswo steht, sondern der Deckel über einer base64url-Kette, die
 * der Dienst selbst ausgegeben hat: reichlich für jeden Sortierschlüssel und
 * klein genug, dass niemand eine Abfragezeichenkette als Ablage benutzt.
 */
export const paginationSchema = z.object({
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
});

/**
 * Übersetzt einen zod-Fehlschlag in `details` des Fehlerformats.
 *
 * Der **Wert** kommt darin nicht vor. Er stammt möglicherweise aus einer
 * fremden E-Mail, und eine Fehlermeldung ist der falsche Ort, um fremden Text
 * weiterzureichen (B-4.3 Punkt 5).
 */
export function toFieldErrors(error: z.ZodError): readonly TaktFieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.length === 0 ? '(rumpf)' : issue.path.join('.'),
    message: issue.message,
    code: issue.code,
  }));
}

/**
 * Liest den Rumpf als JSON, ohne bei kaputtem JSON zu werfen.
 *
 * Ein Wurf landete sonst im allgemeinen Fehlerbehandler und ergäbe 500 — ein
 * Serverfehler für eine fehlerhafte Eingabe. `undefined` läuft in die
 * Schemaprüfung und kommt als 422 mit Feldangaben zurück.
 */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** Fortsetzungsmarke und Seitengröße aus der Abfragezeichenkette. */
export function readPagination(query: Record<string, string | undefined>): {
  cursor?: string;
  limit?: number;
} {
  const parsed = paginationSchema.safeParse({
    ...(query['cursor'] === undefined ? {} : { cursor: query['cursor'] }),
    ...(query['limit'] === undefined ? {} : { limit: query['limit'] }),
  });
  if (!parsed.success) return {};
  return {
    ...(parsed.data.cursor === undefined ? {} : { cursor: parsed.data.cursor }),
    ...(parsed.data.limit === undefined ? {} : { limit: parsed.data.limit }),
  };
}

/** `?flag=true` — alles andere ist `false`. Kein „1", kein „ja", kein Raten. */
export function readFlag(value: string | undefined): boolean {
  return value === 'true';
}
