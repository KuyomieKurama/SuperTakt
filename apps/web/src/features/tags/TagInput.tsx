import { type KeyboardEvent, useId, useMemo, useState } from "react";
import { Combobox as Ark, createListCollection } from "@ark-ui/react/combobox";
import { Portal } from "@ark-ui/react/portal";
import { normalizeTagName, tagNameKey } from "@takt/domain";
import type { ForeignText, Id } from "../../api/types";
import { isPaletteColor } from "@takt/domain";
import { useStructure, type TagInfo } from "../../app/StructureContext";
import { href } from "../../app/router";
import { cx } from "../../lib/cx";
import { Icon } from "../../shared/ui/Icon";
import { Button, InlineMessage, Spinner, type ControlSize } from "../../shared/ui/Primitives";
import { TagChip } from "../../shared/ui/Tag";
import { quotedName } from "../../lib/foreign";
import { Foreign } from "../../shared/ui/Foreign";
import { labels } from "../../lib/labels";
import { ServiceText } from "../../shared/ui/ServiceText";
import { tagTexts } from "./texts";

/**
 * Takt — **die** Tag-Eingabe (A-4.1, A-4.4, I-06, E-052, T-059).
 *
 * ## Eine Eingabe, überall dieselbe
 *
 * Ein Tag wird an vier Stellen gewählt: im Todo-Dialog, in den Standard-Tags,
 * in der Regel eines Pools und als Filter der Todo-Liste. Vier eigene Arten
 * wären für jemanden mit vierzig Tags vier verschiedene Aufgaben.
 *
 * Es ist deshalb eine. Was hier steht, gilt an allen Stellen: dieselbe
 * Vorschlagsliste, dieselbe Tastaturbedienung, dieselbe Anzeige des
 * Ordnerpfades, dieselbe Art, ein Tag wieder loszuwerden.
 *
 * ## Vorschläge folgen der Regel des Dienstes, nicht einer eigenen
 *
 * Verglichen wird über `tagNameKey` aus `packages/domain` — dieselbe Funktion,
 * die der Dienst benutzt und die als `tag.name_key` in der Datenbank steht.
 * Das ist keine Bequemlichkeit: Mit einem eigenen `toLowerCase()` zeigte die
 * Liste „kein Treffer" für einen Namen, den der Dienst unmittelbar darauf als
 * vorhanden erkennt — und der Benutzer bekäme für eine richtige Eingabe die
 * Meldung „Name bereits vergeben". `Backend` = `backend` = `„ Backend "`,
 * `Änderung` = `änderung`, aber `Straße` ≠ `Strasse`.
 *
 * ## Vorhanden und neu sind auseinanderzuhalten (Punkt 4 des Auftraggebers)
 *
 * Ein Vorschlag, der aussieht wie ein vorhandenes Tag und in Wahrheit ein
 * neues anlegt, ist die schlechteste Variante. Deshalb:
 *
 *  - Vorhandene Tags stehen unter der Überschrift „Vorhandene Tags", mit
 *    Punkt, Ordnerpfad und Namen — genau so, wie sie danach am Todo hängen.
 *  - Das Anlegen steht **darunter, abgetrennt**, unter „Neu anlegen", mit
 *    Plus-Zeichen statt Punkt, und der Eintrag sagt in eigenen Worten, was
 *    geschieht und wo das Tag entsteht.
 *  - Ein noch nicht angelegtes Tag trägt als Chip eine gestrichelte Kontur und
 *    das Wort „neu". Zwei Merkmale, keines davon nur Farbe (SC 1.4.1).
 *
 * ## Angelegt wird erst beim Speichern
 *
 * Dieser Baustein schreibt **nichts**. Er meldet dem Aufrufer, welche Namen
 * noch kein Tag haben; angelegt werden sie dort, wo auch das Übrige gespeichert
 * wird. Beim Anlegen eines Todos geschieht das in **einer** Transaktion
 * (`tagNames`) — wer den Dialog abbricht, hinterlässt kein verwaistes Tag.
 *
 * Vorgeschichte: `docs/decisions/tags.md`.
 */

/**
 * Wert des Eintrags „neu anlegen".
 *
 * Muss sich von jeder Tag-Kennung unterscheiden — die kommen aus dem Dienst
 * und sind Kennungen, keine Sätze. Ausgeschrieben und nicht als Sonderzeichen:
 * Ein unsichtbares Steuerzeichen in einer Quelldatei bricht `grep`, `diff` und
 * jedes Werkzeug, das Text erwartet.
 */
const NEW_TAG_VALUE = "__takt_neues_tag__";

/** Mehr Vorschläge liest niemand; die Zahl der übrigen steht darunter. */
const MAX_SUGGESTIONS = 50;

/** Damit die Vorgabe kein neues Set je Durchlauf ist. */
const EMPTY_IDS: ReadonlySet<string> = new Set<string>();

interface Suggestion {
  readonly value: string;
  readonly label: ForeignText;
  readonly path: readonly ForeignText[];
  readonly isDefault: boolean;
  /** Paletten-Schlüssel des Tags (REQ-039); steht als Punkt vor dem Namen. */
  readonly color: string | null;
}

interface TagInputBaseProps {
  readonly label: string;
  /** Kennungen der gewählten, bereits vorhandenen Tags. */
  readonly value: readonly Id[];
  readonly onChange: (next: readonly Id[]) => void;
  readonly hideLabel?: boolean;
  /** Ohne Chips über dem Feld, wenn der Aufrufer die gewählten Tags selbst entfernbar anzeigt. */
  readonly hideChips?: boolean;
  readonly hint?: string;
  /** Steht über den Vorschlägen, solange die Liste offen ist, und beschreibt das Feld. */
  readonly listHint?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly size?: ControlSize;
  readonly className?: string;
}

/**
 * Mit `allowCreate` gehören `newNames` und `onNewNamesChange` dazu — sonst
 * hätte der Benutzer einen Namen getippt, den niemand entgegennimmt. Der
 * Übersetzer hält das fest, damit es kein Aufrufer vergessen kann.
 */
export type TagInputProps = TagInputBaseProps &
  (
    | { readonly allowCreate?: false }
    | {
        readonly allowCreate: true;
        /** Getippte Namen, für die es noch kein Tag gibt. */
        readonly newNames: readonly string[];
        readonly onNewNamesChange: (next: readonly string[]) => void;
      }
  );

/**
 * Die Tag-Eingabe **ohne** Anbindung an den Aufbau.
 *
 * Getrennt, damit sie sich zeigen lässt: Die Musterseite des Designsystems
 * hat keinen `StructureProvider` und soll trotzdem alle Zustände dieses
 * Bausteins nebeneinander stellen können — leer, mit Vorschlägen, ohne
 * Treffer, mit einem neuen Tag, gesperrt. Ein Baustein, dessen Zustände man
 * nur in der laufenden Anwendung sieht, wird nicht abgenommen, sondern
 * geglaubt.
 */
export type TagComboboxProps = TagInputProps & {
  /** Alle wählbaren Tags samt Ordnerpfad. */
  readonly tags: readonly TagInfo[];
  /** Kennungen der Standard-Tags (A-9.1). Werden im Vorschlag angesagt. */
  readonly defaultTagIds?: ReadonlySet<string>;
  /** Sperrt die Eingabe und sagt, dass noch geladen wird. */
  readonly loading?: boolean;
};

export function TagCombobox(props: TagComboboxProps) {
  const {
    label,
    value,
    onChange,
    hideLabel = false,
    hideChips = false,
    hint,
    listHint,
    placeholder = tagTexts().tagInputPlaceholder,
    disabled = false,
    size = "md",
    className,
    tags: allTags,
    loading = false,
  } = props;
  const listHintId = useId();

  const allowCreate = props.allowCreate === true;
  const newNames = props.allowCreate === true ? props.newNames : [];

  const [query, setQuery] = useState("");

  const ready = !loading;
  const defaultTagIds = props.defaultTagIds ?? EMPTY_IDS;

  /**
   * Was zur Eingabe passt — und ob der getippte Name bereits ein Tag ist.
   *
   * Beides in einem Durchgang, weil beides dieselbe Frage ist: Der
   * Vergleichsschlüssel entscheidet über den Treffer **und** darüber, ob
   * „neu anlegen" überhaupt angeboten werden darf.
   */
  const { suggestions, hiddenCount, exactMatch } = useMemo(() => {
    const needle = tagNameKey(query);
    let exact: TagInfo | undefined;

    const scored: { readonly info: TagInfo; readonly rank: number }[] = [];
    for (const info of allTags) {
      const key = tagNameKey(info.tag.name);
      if (needle.length > 0 && key === needle) exact = info;

      if (needle.length === 0) {
        scored.push({ info, rank: 2 });
        continue;
      }
      if (key === needle) scored.push({ info, rank: 0 });
      else if (key.startsWith(needle)) scored.push({ info, rank: 1 });
      else if (key.includes(needle)) scored.push({ info, rank: 2 });
      else if (tagNameKey(info.path.join(" ")).includes(needle)) scored.push({ info, rank: 3 });
    }

    scored.sort((a, b) =>
      a.rank === b.rank ? a.info.tag.name.localeCompare(b.info.tag.name, "de") : a.rank - b.rank,
    );

    const visible = scored.slice(0, MAX_SUGGESTIONS);
    return {
      exactMatch: exact,
      hiddenCount: scored.length - visible.length,
      suggestions: visible.map<Suggestion>(({ info }) => ({
        value: info.tag.id,
        label: info.tag.name,
        path: info.path,
        isDefault: defaultTagIds.has(info.tag.id),
        color: info.tag.color,
      })),
    };
  }, [allTags, query, defaultTagIds]);

  // Der getippte Name in Anzeigeform — dieselbe Normalisierung, die der Dienst
  // beim Anlegen anwendet. Was der Benutzer im Eintrag liest, ist damit genau
  // der Name, der entsteht.
  const pendingName = normalizeTagName(query);
  const alreadyPending = newNames.some((name) => tagNameKey(name) === tagNameKey(pendingName));
  const canCreate =
    allowCreate && pendingName.length > 0 && exactMatch === undefined && !alreadyPending;

  const createItem = useMemo<Suggestion>(
    () => ({ value: NEW_TAG_VALUE, label: pendingName, path: [], isDefault: false, color: null }),
    [pendingName],
  );

  const collection = useMemo(
    () =>
      createListCollection<Suggestion>({
        items: canCreate ? [...suggestions, createItem] : suggestions,
        itemToValue: (item) => item.value,
        itemToString: (item) => item.label,
      }),
    [suggestions, canCreate, createItem],
  );

  const addNewName = (name: string): void => {
    if (props.allowCreate !== true) return;
    if (name.length === 0) return;
    const key = tagNameKey(name);
    if (props.newNames.some((existing) => tagNameKey(existing) === key)) return;
    props.onNewNamesChange([...props.newNames, name]);
  };

  const removeNewName = (name: string): void => {
    if (props.allowCreate !== true) return;
    props.onNewNamesChange(props.newNames.filter((existing) => existing !== name));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    // Rücktaste im leeren Feld nimmt das zuletzt gewählte Tag zurück. Der
    // gewohnte Griff bei einer Chip-Eingabe — und er ersetzt keinen der
    // Entfernen-Knöpfe, er kommt dazu.
    if (event.key !== "Backspace" || query.length > 0) return;
    const lastNew = newNames[newNames.length - 1];
    if (lastNew !== undefined) {
      event.preventDefault();
      removeNewName(lastNew);
      return;
    }
    const lastTag = value[value.length - 1];
    if (lastTag !== undefined) {
      event.preventDefault();
      onChange(value.filter((id) => id !== lastTag));
    }
  };

  const chips = (
    <>
      {value.map((id) => {
        const info = allTags.find((candidate) => candidate.tag.id === id);
        return (
          <li key={id}>
            <TagChip
              label={info?.tag.name ?? tagTexts().unknownTag}
              {...(info === undefined ? {} : { path: info.path })}
              size="sm"
              color={info?.tag.color ?? null}
              isDefault={defaultTagIds.has(id)}
              disabled={disabled}
              onRemove={() => onChange(value.filter((other) => other !== id))}
            />
          </li>
        );
      })}
      {newNames.map((name) => (
        <li key={`neu-${name}`}>
          <TagChip
            label={name}
            size="sm"
            isNew
            disabled={disabled}
            onRemove={() => removeNewName(name)}
          />
        </li>
      ))}
    </>
  );

  const hasChips = !hideChips && (value.length > 0 || newNames.length > 0);

  return (
    <Ark.Root
      collection={collection}
      multiple
      closeOnSelect={false}
      openOnClick
      disabled={disabled || !ready}
      inputValue={query}
      value={[...value]}
      /*
       * `autohighlight`: Der erste Treffer ist beim Tippen hervorgehoben, die
       * Eingabetaste nimmt ihn.
       *
       * Ohne das täte die Eingabetaste **nichts**, solange der Benutzer nicht
       * vorher mit der Pfeiltaste in die Liste gegangen ist — und wer einen
       * neuen Tagnamen tippt und dann Eingabe drückt, erwartet zu Recht, dass
       * er angelegt wird. Was die Taste tut, ist dabei sichtbar: Die
       * hervorgehobene Zeile steht unter dem Feld, und das Anlegen steht dort
       * mit eigener Überschrift.
       */
      inputBehavior="autohighlight"
      onInputValueChange={(details) => setQuery(details.inputValue)}
      onValueChange={(details) => {
        if (details.value.includes(NEW_TAG_VALUE)) {
          addNewName(pendingName);
          setQuery("");
          return;
        }
        onChange(details.value);
      }}
      className={cx("field", "taginput", `taginput--${size}`, className)}
    >
      <Ark.Label className={cx("field__label", hideLabel && "visually-hidden")}>
        {label}
      </Ark.Label>

      {hasChips ? (
        <ul className="taginput__chips" aria-label={tagTexts().chosen(label)}>
          {chips}
        </ul>
      ) : null}

      <Ark.Control className="taginput__control">
        <span className="taginput__icon" aria-hidden>
          <Icon name="tag" size={15} />
        </span>
        <Ark.Input
          className="taginput__input"
          placeholder={ready ? placeholder : tagTexts().tagsLoadingDots}
          autoComplete="off"
          {...(listHint === undefined ? {} : { "aria-describedby": listHintId })}
          onKeyDown={onKeyDown}
        />
        {ready ? (
          <Ark.Trigger className="taginput__toggle" aria-label={tagTexts().showAllTags}>
            <Icon name="chevron-down" size={14} />
          </Ark.Trigger>
        ) : (
          <Spinner size={14} label={tagTexts().tagsLoading} />
        )}
      </Ark.Control>

      <Portal>
        <Ark.Positioner className="popover-layer">
          <Ark.Content className="combobox__content">
            {listHint === undefined ? null : <p className="combobox__more" id={listHintId}>{listHint}</p>}
            <Ark.List>
              {suggestions.length > 0 ? (
                <Ark.ItemGroup>
                  <Ark.ItemGroupLabel className="combobox__group-label">
                    {tagTexts().existingTags}
                  </Ark.ItemGroupLabel>
                  {suggestions.map((item) => (
                    <Ark.Item key={item.value} item={item} className="combobox__option">
                      <span
                        className="combobox__option-dot"
                        aria-hidden
                        {...(item.color !== null && isPaletteColor(item.color) ? { "data-tag-color": item.color } : {})}
                      />
                      <span className="combobox__option-text">
                        <Ark.ItemText className="combobox__option-label">
                          {item.path.length > 0 ? (
                            <span className="combobox__option-path">
                              <Foreign value={item.path.join(" / ")} />
                              {" / "}
                            </span>
                          ) : null}
                          <Foreign value={item.label} />
                        </Ark.ItemText>
                        {item.isDefault ? (
                          <span className="combobox__option-hint">
                            {tagTexts().defaultTagHint}
                          </span>
                        ) : null}
                      </span>
                      <Ark.ItemIndicator className="combobox__option-check">
                        <Icon name="check" size={14} />
                      </Ark.ItemIndicator>
                    </Ark.Item>
                  ))}
                </Ark.ItemGroup>
              ) : null}

              {hiddenCount > 0 ? (
                <p className="combobox__more">
                  {tagTexts().moreTagsMatch(hiddenCount)}
                </p>
              ) : null}

              {canCreate ? (
                <Ark.ItemGroup className="combobox__group--new">
                  <Ark.ItemGroupLabel className="combobox__group-label">
                    {tagTexts().createNew}
                  </Ark.ItemGroupLabel>
                  <Ark.Item item={createItem} className="combobox__option combobox__option--new">
                    <span className="combobox__option-plus" aria-hidden>
                      <Icon name="plus" size={13} />
                    </span>
                    <span className="combobox__option-text">
                      <Ark.ItemText className="combobox__option-label">
                        {tagTexts().createAsTag(quotedName(pendingName))}
                      </Ark.ItemText>
                      <span className="combobox__option-hint">
                        {tagTexts().createHint}
                      </span>
                    </span>
                  </Ark.Item>
                </Ark.ItemGroup>
              ) : null}

              {suggestions.length === 0 && !canCreate ? (
                <p className="combobox__empty">
                  {allTags.length === 0
                    ? tagTexts().noTagYet
                    : tagTexts().noTagMatches(quotedName(pendingName))}{" "}
                  {allowCreate ? (
                    tagTexts().typeToCreate
                  ) : (
                    <>
                      {tagTexts().createUnderBefore}
                      <a href={href("settings", undefined, { bereich: "tags" })}>{tagTexts().createUnderLink}</a>
                      {tagTexts().createUnderAfter}
                    </>
                  )}
                </p>
              ) : null}
            </Ark.List>
          </Ark.Content>
        </Ark.Positioner>
      </Portal>

      {hint === undefined ? null : <p className="field__hint">{hint}</p>}
    </Ark.Root>
  );
}

/* Angebunden an den Aufbau                                             */

/**
 * Die Tag-Eingabe, wie die Anwendung sie benutzt.
 *
 * Sie holt die Tags aus dem `StructureContext` — dort liegen sie ohnehin, für
 * acht Ansichten, einmal geladen. Die drei Zustände dieser Quelle bekommen
 * hier jeweils eine Antwort und nicht bloß der eine gute:
 *
 *  - **lädt** — das Feld steht da, ist gesperrt und sagt, worauf es wartet.
 *    Es verschwindet nicht, damit das Formular nicht springt.
 *  - **Fehler** — eine Meldung mit einem Weg zurück (Abschnitt 15: eine
 *    Fehlermeldung ohne Wiederholungsknopf ist eine Sackgasse).
 *  - **bereit** — die Eingabe.
 */
export function TagInput(props: TagInputProps) {
  const structure = useStructure();

  const defaultTagIds = useMemo(() => {
    const ids = new Set<string>();
    if (structure.state.status === "ready") {
      for (const entry of structure.state.value.defaultTags) ids.add(entry.tagId);
    }
    return ids;
  }, [structure.state]);

  if (structure.state.status === "error") {
    return (
      <div className={cx("field", props.className)}>
        <span className={cx("field__label", props.hideLabel === true && "visually-hidden")}>
          {props.label}
        </span>
        <InlineMessage
          tone="danger"
          title={tagTexts().tagsFailed}
          action={
            <Button size="sm" iconStart="rotate-ccw" onClick={structure.reload}>
              {labels().retry}
            </Button>
          }
        >
          <ServiceText text={structure.state.message} fromService={structure.state.fromService} />{" "}
          {tagTexts().noTagWithoutList}
        </InlineMessage>
      </div>
    );
  }

  return (
    <TagCombobox
      {...props}
      tags={structure.allTags}
      defaultTagIds={defaultTagIds}
      loading={structure.state.status === "loading"}
    />
  );
}
