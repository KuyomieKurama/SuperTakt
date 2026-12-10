import { MAX_NAME_LENGTH, isPaletteColor } from "@takt/domain";
import { useCallback, useMemo, useState } from "react";
import {
  createTag,
  createTagFolder,
  deleteTag,
  deleteTagFolder,
  moveTagFolder,
  renameTagFolder,
  updateTag,
} from "./api";
import type { ForeignText, TagTree as TagTreeData } from "../../api/types";
import { useRefresh } from "../../app/RefreshContext";
import { navigate } from "../../app/router";
import { useStructure } from "../../app/StructureContext";
import { useToasts } from "../../app/ToastContext";
import { useMutation } from "../../app/useAsync";
import { ColorTilePicker, type ColorTileChoice } from "../../shared/ui/ColorTilePicker";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Foreign } from "../../shared/ui/Foreign";
import { FormDialog, TextField } from "../../shared/ui/FormDialog";
import { Button, Card, EmptyState, InlineMessage } from "../../shared/ui/Primitives";
import { Select } from "../../shared/ui/Select";
import { errorMessageWithRules } from "../../lib/errorText";
import { flatFolders } from "../../lib/folderPaths";
import { quotedName } from "../../lib/foreign";
import { TagPath } from "../../shared/ui/Tag";
import { TagTree } from "./TagTree";
import { findSelection, folderName, pathOf, toTreeNodes, type Selection } from "./treeData";
import { labels } from "../../lib/labels";
import { ServiceText } from "../../shared/ui/ServiceText";
import { tagTexts } from "./texts";

/**
 * Tags und Ordner — S-08.
 *
 * ## Tiefe Bäume bleiben navigierbar (A-4.3, A-13.3)
 *
 * Der Baum ist beliebig tief. Er wird in **einem** Aufruf geladen und als
 * `tree`/`treeitem` ausgezeichnet: aufklappen mit Pfeil rechts, zuklappen mit
 * Pfeil links, wandern mit Pfeil hoch und runter — die übliche Bedienung, die
 * ein Bildschirmleser ansagt („Ebene 3 von 5“). Wo ein Tag außerhalb des
 * Baums steht, steht sein voller Pfad daneben, gekürzt in der Mitte statt am
 * Ende: Ein Pfad, der mit „Kunden / …“ abbricht, sagt nichts.
 *
 * Vorgeschichte: `docs/decisions/tags.md`.
 */
export function TagAdministration({ tree }: { readonly tree: TagTreeData }) {
  const structure = useStructure();
  const toasts = useToasts();
  const { bump } = useRefresh();
  const mutation = useMutation();

  const [selected, setSelected] = useState<Selection>(null);
  const [tagDialog, setTagDialog] = useState(false);
  const [folderDialog, setFolderDialog] = useState(false);
  const [renameDialog, setRenameDialog] = useState(false);
  const [moveDialog, setMoveDialog] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Selection>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [name, setName] = useState("");
  /**
   * Wurde das Namensfeld schon einmal verlassen? (Befund O-DZ, T-167.)
   *
   * Drei Dialoge teilen sich `name`, und in allen dreien ist die Schaltfläche
   * bei leerem Feld gesperrt — `onSubmit` läuft also nie, und eine Meldung, die
   * dort entstünde, sähe niemand. Sie entsteht deshalb beim **Verlassen** des
   * Feldes, nicht beim Tippen (SC 3.3.1). Seit E-084 ist sie zugleich die
   * einzige, die es hier noch gibt: `noValidate` nimmt dem Formular Chromiums
   * eigene, englische Sprechblase.
   */
  const [nameTouched, setNameTouched] = useState(false);
  const [targetFolder, setTargetFolder] = useState<string>("");
  /** Farbwahl im Anlegen- (vorn „Automatisch“) und im Bearbeiten-Dialog eines Tags (REQ-039, T1). `null` = keine Kachel. */
  const [colorChoice, setColorChoice] = useState<ColorTileChoice | null>("auto");
  /*
   * Eigener Vorgang neben `mutation`: Der Dialog zeigt seinen Fehler im
   * Dialog, das Ziehen hat keinen Dialog, in dem er stehen koennte. Beides
   * ueber denselben Zustand laufen zu lassen hiesse, dass ein misslungenes
   * Ziehen den naechsten Dialog mit einer alten Meldung oeffnet.
   */
  const dragMove = useMutation();

  /**
   * Ein Namensdialog beginnt — Wert setzen und die Meldung zurücknehmen.
   *
   * Die vier Einstiege (Ordner, Tag, erster Tag, Umbenennen) laufen über diesen
   * einen Weg, damit kein fünfter entsteht, der das Zurücksetzen vergisst: Eine
   * stehengebliebene Meldung begrüßte den nächsten Dialog mit dem Tadel des
   * vorigen.
   *
   * `ForeignText` und nicht `string`: Beim Umbenennen kommt der Vorschlag aus
   * dem Bestand, also von außen (E-063). Wer die Herkunft am Parameter fallen
   * ließe, verlöre sie für jede Prüfung dahinter — `proof:foreign` misst genau
   * das.
   */
  const beginNaming = (initial: ForeignText): void => {
    setName(initial);
    setNameTouched(false);
  };

  /*
    Grundform aus T-177 P-3, erstes Wort ist die Feldbeschriftung (P-2). Drei
    Dialoge, dieselbe Beschriftung, derselbe Fall — also dreimal derselbe Satz.
  */
  const nameError = nameTouched && name.trim().length === 0 ? labels().nameMissing : undefined;


  const nodes = useMemo(() => toTreeNodes(tree), [tree]);
  const folders = useMemo(() => flatFolders(tree), [tree]);

  const after = useCallback(() => {
    structure.reload();
    bump();
  }, [bump, structure]);

  const currentFolderId =
    selected === null ? null : selected.kind === "folder" ? selected.id : selected.folderId;
  const text = tagTexts();

  return (
    <>
      <Card
        title={text.tagsAndFolders}
        description={text.tagsLead}
        actions={
          <>
            <Button
              size="sm"
              variant="secondary"
              iconStart="folder"
              onClick={() => {
                beginNaming("");
                setFolderDialog(true);
              }}
            >
              {text.folder}
            </Button>
            <Button
              size="sm"
              variant="primary"
              iconStart="plus"
              onClick={() => {
                beginNaming("");
                setColorChoice("auto");
                setTagDialog(true);
              }}
            >
              {text.tag}
            </Button>
          </>
        }
      >
        {nodes.length === 0 ? (
          <EmptyState
            icon="tag"
            title={text.noTagTitle}
            description={text.noTagBody}
            action={
              <Button
                variant="primary"
                iconStart="plus"
                onClick={() => {
                  beginNaming("");
                  setColorChoice("auto");
                  setTagDialog(true);
                }}
              >
                {text.firstTag}
              </Button>
            }
          />
        ) : (
          <div className="tags-split">
            {/*
              Ein misslungenes Ziehen hat keinen Dialog, in dem der Grund
              stehen koennte — zum Beispiel `tag_folder_cycle`, wenn der
              Bestand zwischenzeitlich ein anderer war als der angezeigte.
              Die Meldung steht deshalb ueber dem Baum und bleibt, bis sie
              gelesen ist.
            */}
            {dragMove.error === null ? null : (
              <InlineMessage
                className="tags-split__error"
                tone="danger"
                title={text.moveFailed}
                onDismiss={dragMove.clearError}
              >
                <ServiceText text={dragMove.error} fromService={dragMove.errorFromService} />
              </InlineMessage>
            )}
            <TagTree
              nodes={nodes}
              label={text.tagsAndFolders}
              selectedId={selected?.id ?? null}
              moveBusy={dragMove.busy}
              onSelect={(node) => {
                const found = findSelection(tree, node.id);
                setSelected(found);
              }}
              onMove={(node, targetFolderId) => {
                void dragMove.run(async () => {
                  /*
                   * Zwei Wege, ein Ziel — die beiden Routen sind aber nicht
                   * dieselbe (I-07, I-08): Ein Tag zieht um, indem sein
                   * `folderId` neu gesetzt wird; ein Ordner hat dafuer eine
                   * eigene Route, weil dort die Zyklusprüfung sitzt (A-4.6).
                   * Der Schluessel heisst `newParentId` — er hiess hier bis
                   * T-050 anders und legte das Verschieben lahm.
                   */
                  if (node.kind === "tag") await updateTag(node.id, { folderId: targetFolderId });
                  else await moveTagFolder(node.id, targetFolderId);
                  after();
                  const words = tagTexts();
                  const place =
                    targetFolderId === null
                      ? words.atRoot
                      : words.inFolder(quotedName(folderName(tree, targetFolderId)));
                  toasts.success(words.nowLies(quotedName(node.label), place));
                });
              }}
            />

            <div className="tags-detail">
              {selected === null ? (
                <p className="muted">
                  {text.pickEntry}
                </p>
              ) : (
                <>
                  <p className="tags-detail__kind overline">
                    {selected.kind === "folder" ? text.folder : text.tag}
                  </p>
                  <h4 className="tags-detail__name">
                    <Foreign value={selected.name} />
                  </h4>
                  <p className="tags-detail__path">
                    <TagPath segments={pathOf(tree, selected.id)} />
                  </p>

                  {selected.kind === "tag" ? (
                    <p
                      className="tags-detail__color"
                      {...(selected.color !== null && isPaletteColor(selected.color)
                        ? { "data-tag-color": selected.color }
                        : {})}
                    >
                      <span className="tags-detail__color-label">{text.tagColor}</span>
                      {selected.color !== null && isPaletteColor(selected.color) ? (
                        <>
                          <span className="tag-swatch" aria-hidden />
                          <span>{labels().priorityColors[selected.color]}</span>
                        </>
                      ) : (
                        <span>{text.tagColorNone}</span>
                      )}
                    </p>
                  ) : null}

                  <div className="tags-detail__actions">
                    <Button
                      size="sm"
                      variant="secondary"
                      iconStart="pencil"
                      onClick={() => {
                        beginNaming(selected.name);
                        setColorChoice(selected.kind === "tag" ? selected.color : null);
                        setRenameDialog(true);
                      }}
                    >
                      {selected.kind === "tag" ? text.editTag : text.rename}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      iconStart="folder-open"
                      onClick={() => {
                        setTargetFolder(
                          (selected.kind === "tag" ? selected.folderId : selected.parentId) ?? "",
                        );
                        setMoveDialog(true);
                      }}
                    >
                      {text.move}
                    </Button>
                    {selected.kind === "tag" ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        iconStart="filter"
                        onClick={() => navigate("todos", undefined, { tag: selected.id })}
                      >
                        {text.todosWithTag}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="danger"
                      iconStart="trash"
                      onClick={() => {
                        setDeleteError(null);
                        setPendingDelete(selected);
                      }}
                    >
                      {text.delete}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Neuer Tag */}
      <FormDialog
        open={tagDialog}
        title={text.newTagTitle}
        description={currentFolderId === null ? text.newTagAtRoot : text.newTagInFolder}
        submitLabel={text.create}
        submitDisabled={name.trim().length === 0}
        busy={mutation.busy}
        error={mutation.error}
        errorFromService={mutation.errorFromService}
        onSubmit={() => {
          void mutation.run(async () => {
            await createTag({
              name: name.trim(),
              folderId: currentFolderId,
              color: colorChoice === "auto" || colorChoice === null ? null : colorChoice,
            });
            setTagDialog(false);
            after();
            toasts.success(tagTexts().tagCreated);
          });
        }}
        onCancel={() => setTagDialog(false)}
      >
        <TextField
          label={text.name}
          value={name}
          onChange={setName}
          onTouched={() => setNameTouched(true)}
          required
          maxLength={MAX_NAME_LENGTH}
          {...(nameError === undefined ? {} : { error: nameError })}
        />
        <ColorTilePicker
          value={colorChoice}
          onChange={setColorChoice}
          allowAuto
          legend={text.tagColor}
          hint={text.tagColorHint}
          autoHint={text.tagColorAutoHint}
          autoLabel={text.tagColorAuto}
        />
      </FormDialog>

      {/* Neuer Ordner */}
      <FormDialog
        open={folderDialog}
        title={text.newFolderTitle}
        description={text.newFolderLead}
        submitLabel={text.create}
        submitDisabled={name.trim().length === 0}
        busy={mutation.busy}
        error={mutation.error}
        errorFromService={mutation.errorFromService}
        onSubmit={() => {
          void mutation.run(async () => {
            await createTagFolder({ name: name.trim(), parentId: currentFolderId });
            setFolderDialog(false);
            after();
            toasts.success(tagTexts().folderCreated);
          });
        }}
        onCancel={() => setFolderDialog(false)}
      >
        <TextField
          label={text.name}
          value={name}
          onChange={setName}
          onTouched={() => setNameTouched(true)}
          required
          maxLength={MAX_NAME_LENGTH}
          {...(nameError === undefined ? {} : { error: nameError })}
        />
      </FormDialog>

      {/* Umbenennen */}
      <FormDialog
        open={renameDialog}
        title={selected?.kind === "tag" ? text.editTagTitle : text.rename}
        {...(selected?.kind === "tag" ? { description: text.editTagLead } : {})}
        submitLabel={text.save}
        submitDisabled={name.trim().length === 0}
        busy={mutation.busy}
        error={mutation.error}
        errorFromService={mutation.errorFromService}
        onSubmit={() => {
          const target = selected;
          if (target === null) return;
          void mutation.run(async () => {
            if (target.kind === "tag") {
              // Die Farbe geht nur mit, wenn eine Kachel gewählt ist (REQ-039); „keine“ ändert nichts.
              const color = colorChoice === null || colorChoice === "auto" ? undefined : colorChoice;
              await updateTag(target.id, { name: name.trim(), ...(color === undefined ? {} : { color }) });
              setSelected({ ...target, name: name.trim(), color: color ?? target.color });
            } else {
              await renameTagFolder(target.id, name.trim());
              setSelected({ ...target, name: name.trim() });
            }
            setRenameDialog(false);
            after();
            toasts.success(target.kind === "tag" ? tagTexts().tagSaved : tagTexts().renamed);
          });
        }}
        onCancel={() => setRenameDialog(false)}
      >
        <TextField
          label={text.name}
          value={name}
          onChange={setName}
          onTouched={() => setNameTouched(true)}
          required
          maxLength={MAX_NAME_LENGTH}
          {...(nameError === undefined ? {} : { error: nameError })}
        />
        {selected?.kind === "tag" ? (
          <ColorTilePicker
            value={colorChoice}
            onChange={setColorChoice}
            allowAuto={false}
            legend={text.tagColor}
            hint={colorChoice === null ? text.tagColorUnset : text.tagColorHint}
            autoHint={text.tagColorAutoHint}
            autoLabel={text.tagColorAuto}
            extra={
              selected.legacyColor !== null && selected.color !== null ? (
                <p className="field__hint">
                  {text.tagColorLegacyBefore} <Foreign value={selected.legacyColor} />.{" "}
                  {text.tagColorLegacyAfter(labels().priorityColors[selected.color])}
                </p>
              ) : null
            }
          />
        ) : null}
      </FormDialog>

      {/* Verschieben — I-07 und I-08 */}
      <FormDialog
        open={moveDialog}
        title={selected?.kind === "tag" ? text.moveTagTitle : text.nestFolderTitle}
        description={selected?.kind === "tag" ? text.moveTagLead : text.nestFolderLead}
        submitLabel={text.move}
        busy={mutation.busy}
        error={mutation.error}
        errorFromService={mutation.errorFromService}
        onSubmit={() => {
          const target = selected;
          if (target === null) return;
          const parentId = targetFolder.length === 0 ? null : targetFolder;
          void mutation.run(async () => {
            if (target.kind === "tag") await updateTag(target.id, { folderId: parentId });
            else await moveTagFolder(target.id, parentId);
            setMoveDialog(false);
            after();
            toasts.success(tagTexts().moved);
          });
        }}
        onCancel={() => setMoveDialog(false)}
      >
        {/*
          Nicht „Zielordner" (Befund C-18): So heißt in S-07 und S-09 der
          Ordner, in den die Exportdatei geschrieben wird, und der hat mit
          einem Tag-Ordner nichts zu tun. Ein Wort für zwei Sachen ist genau
          die Verwechslung, die man in einer Ordnerauswahl nicht brauchen kann.
        */}
        <Select
          label={selected?.kind === "tag" ? text.folderForTag : text.newParentFolder}
          value={targetFolder}
          onChange={setTargetFolder}
          options={[
            { value: "", label: text.rootLevel },
            ...folders
              .filter((folder) => selected === null || folder.id !== selected.id)
              .map((folder) => ({ value: folder.id, label: folder.path.join(" / ") })),
          ]}
        />
      </FormDialog>

      {/*
        Nach einer Absage des Dienstes ist das hier kein Bestätigungsdialog
        mehr, sondern eine Auskunft — und er sagt das auch (T-097 Frage 1,
        R-2a Abschnitt 5.2).

        Ein Titel, der weiter „Ordner löschen?" fragt, stellt eine Frage, die
        schon beantwortet ist — und die Hauptaktion darunter wäre genau die
        Handlung, die eben gescheitert ist. `StatusSettings` macht es an
        derselben Stelle genauso; zwei Muster für denselben Vorgang lehren,
        daß eines davon keine Bedeutung hat.

        Für Vorlesehilfen ist der Wechsel der **einzige** Weg, von der Absage
        zu erfahren (SC 4.1.3): Der Hinweistext liegt in `aria-describedby` und
        ist keine Statusmeldung; der Knopf dagegen trägt den Fokus, und ein
        Namenswechsel unter dem Fokus wird angesagt.
      */}
      <ConfirmDialog
        open={pendingDelete !== null}
        tone="danger"
        title={
          deleteError !== null
            ? pendingDelete?.kind === "folder"
              ? text.folderNotDeleted
              : text.tagNotDeleted
            : pendingDelete?.kind === "folder"
              ? text.deleteFolderTitle
              : text.deleteTagTitle
        }
        description={
          pendingDelete === null
            ? ""
            : deleteError === null
              ? text.willBeRemoved(quotedName(pendingDelete.name))
              : text.stillExists(quotedName(pendingDelete.name))
        }
        /*
          Vorwarnung und Absage sind seit T-118 zwei Eigenschaften (B-5 aus
          T-116, SC 4.1.3).

          Bis dahin trugen beide dieselbe: `deleteError ?? Vorwarnung`. Das ist
          sichtbar richtig und für eine Vorlesehilfe stumm — die Absage lag in
          `aria-describedby`, und eine Beschreibung wird nicht erneut
          vorgelesen, wenn sie sich ändert. Gehört hat sie nur den neuen
          Knopfnamen „Erneut versuchen" und kein Wort davon, **warum**, obwohl
          genau dieser Satz seit T-097 die Regeln beim Namen nennt.

          Die Vorwarnung sagt, woran das Löschen scheitern kann; seit T-089 sind
          das je zwei Gründe, der Inhalt und die Regel.
        */
        consequence={
          pendingDelete?.kind === "folder"
            ? text.deleteFolderConsequence
            : text.deleteTagConsequence
        }
        {...(deleteError === null ? {} : { refusal: deleteError })}
        confirmLabel={deleteError === null ? text.delete : labels().retry}
        cancelLabel={deleteError === null ? labels().cancel : labels().close}
        onConfirm={() => {
          const target = pendingDelete;
          if (target === null) return;
          /*
            „Erneut versuchen" beginnt von vorn: Bliebe die alte Meldung
            stehen, zeigte der Dialog beim zweiten Fehlschlag nicht, daß
            überhaupt etwas geschehen ist.
          */
          setDeleteError(null);
          void (target.kind === "tag" ? deleteTag(target.id) : deleteTagFolder(target.id))
            .then(() => {
              setPendingDelete(null);
              setSelected(null);
              after();
              toasts.success(tagTexts().deleted);
            })
            .catch((cause: unknown) => {
              /*
                Mit den Regeln beim Namen (T-097). Der Dienst weist ein Tag und
                einen Ordner mit demselben Schlüssel ab (`tag_in_use`) und legt
                seit T-089 in `details` ab, **welche** Regeln ihn verwenden.
                Bis T-097 stand hier nur `cause.message`, und die Namen fielen
                unter den Tisch — bei zwanzig Regeln ist das der Unterschied
                zwischen einer Auskunft und einer Suche.
              */
              setDeleteError(errorMessageWithRules(cause));
            });
        }}
        onCancel={() => {
          setPendingDelete(null);
          setDeleteError(null);
        }}
      />
    </>
  );
}
