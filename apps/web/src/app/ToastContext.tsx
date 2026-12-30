import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Icon, type IconName } from "../shared/ui/Icon";
import { Button, IconButton } from "../shared/ui/Primitives";
import { cx } from "../lib/cx";
import { labels } from "../lib/labels";

/**
 * Takt — Rückmeldung nach einer Handlung.
 *
 * Abschnitt 16 verlangt für **jede** Interaktion eine sichtbare Rückmeldung.
 * Sie steht hier an einer Stelle, damit sie überall gleich aussieht und
 * überall angesagt wird.
 *
 * Zwei Regeln:
 *
 * 1. **Eine Meldung mit Rückweg verschwindet nicht von selbst.** „Rückgängig“
 *    ist nutzlos, wenn es weg ist, bevor man es gelesen hat (SC 2.2.1). Ohne
 *    Rückweg schließt die Meldung nach acht Sekunden.
 * 2. **Angesagt wird höflich, nicht laut.** `aria-live="polite"` unterbricht
 *    den Vorleser nicht mitten im Satz. Fehler sind die Ausnahme; sie stehen
 *    in `role="alert"`.
 * 3. **Und sie wird auch nicht verdrängt.** Der Stapel hat eine Obergrenze,
 *    aber eine Meldung mit Rückweg zählt nicht zu denen, die dafür weichen —
 *    siehe {@link evict}. Regel 1 wäre sonst an der Stelle unterlaufen, an der
 *    es darauf ankommt.
 */

export type ToastTone = "success" | "info" | "warning" | "danger";

export interface ToastAction {
  readonly label: string;
  readonly onSelect: () => void;
}

export interface ToastInput {
  readonly tone: ToastTone;
  readonly title: string;
  /** Zweite Zeile. Sagt, was jetzt anders ist. */
  readonly body?: string;
  /** `body` is the service's own message and stays German (A-28.2, E-123 point 5). */
  readonly bodyFromService?: boolean;
  /** The way back. Carries the undo symbol. */
  readonly action?: ToastAction;
  /** Leads on to the result, next to or without a way back. Protected like `action`. */
  readonly openAction?: ToastAction;
  /**
   * A newer toast with the same key replaces the older one, so repeated actions of one kind
   * (reordering, welle-18-fluss.md 3.3) never stack.
   */
  readonly replaceKey?: string;
  /** Only for the close button, not when the action, the timer or `replaceKey` removes the message. */
  readonly onClose?: () => void;
}

interface Toast extends ToastInput {
  readonly id: number;
}

const TONE_ICON: Readonly<Record<ToastTone, IconName>> = {
  success: "check-circle",
  info: "info",
  warning: "alert-triangle",
  danger: "alert-circle",
};

export interface ToastApi {
  readonly show: (toast: ToastInput) => void;
  /** Kurzform für den häufigsten Fall. */
  readonly success: (title: string, body?: string) => void;
  /** `bodyFromService`: the body is `errorMessage(cause)` of a service error (`isServiceError`). */
  readonly failure: (title: string, body?: string, bodyFromService?: boolean) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToasts(): ToastApi {
  const api = useContext(ToastContext);
  if (api === null) {
    throw new Error("useToasts is only available inside ToastProvider.");
  }
  return api;
}

const AUTO_DISMISS_MS = 8000;

/**
 * Wie viele Meldungen gleichzeitig stehen dürfen.
 *
 * Vier, und die Zahl ist eine **Anzeige**grenze: Eine Meldung ist bis zu
 * 26 rem breit und drei Zeilen hoch, der Stapel sitzt in der unteren Ecke. Ab
 * der fünften verdeckt er den Bereich, in dem gerade gearbeitet wird, und die
 * jüngste Meldung — die einzige, die zur letzten Handlung gehört — steht am
 * weitesten unten in einem Turm, den niemand liest.
 *
 * Bis T-108 hieß die Regel `previous.slice(-3)`: Die fünfte Meldung warf die
 * älteste hinaus, **gleich welche**. Siehe {@link evict}, warum das seit E-059
 * nicht mehr genügt.
 */
const MAX_TOASTS = 4;

function hasAnyAction(toast: ToastInput): boolean {
  return toast.action !== undefined || toast.openAction !== undefined;
}

/**
 * Macht Platz für eine neue Meldung — und überspringt dabei jede mit Rückweg
 * (W-10 aus R-2a, SC 2.2.1).
 *
 * ## Warum eine Meldung mit Aktion nicht verdrängt werden darf
 *
 * Seit E-059 fragt „Vom Board nehmen" nicht mehr nach, sondern bietet
 * „Rückgängig" im Toast an; dasselbe gilt für „Erledigt" und für die
 * Wiederaufnahme nach A-2.5. Eine Verdrängung nimmt diesen Knopf weg, ohne daß
 * der Benutzer etwas getan oder gelesen hätte — still, und genau deshalb
 * schlimmer als selten.
 *
 * **Auf das richtige Maß gebracht (B-2 aus T-116).** Bis T-118 stand hier, der
 * Knopf sei der **einzige** Rückweg. Das ist zu stark: „Erledigt" läßt sich an
 * drei Flächen von Hand umlegen, und die Gegenhandlung zu „Vom Board nehmen"
 * steht dauerhaft in der Regelliste (`TagsScreen.tsx`). Der Rückweg im Toast
 * ist die **bequeme** Umkehr, nicht die einzige. Er bleibt trotzdem geschützt:
 * Eine Umkehr, die still verschwindet, während der Benutzer sie liest, kostet
 * ihn den Weg zurück in dem Augenblick, in dem er ihn gehen wollte — und er
 * merkt es nicht einmal. Die Begründung muß das Maß haben, das sie hat, sonst
 * trägt der nächste Umbau eine, die schon einmal überzogen war.
 *
 * ## Was einer Meldung mit Aktion weiterhin passieren kann
 *
 * Zwei Wege bleiben, und beide gehören dem Benutzer:
 *
 *  - **Ihre eigene Zeit.** Läuft für sie eine Frist, endet sie damit wie jede
 *    andere. Für eine Meldung mit Rückweg läuft heute keine (Regel 1 im Kopf
 *    dieser Datei) — verlängert wird durch diese Änderung trotzdem nichts,
 *    denn die Frist steht in `ToastItem` und nicht hier.
 *  - **„Schließen".** Der Schließknopf steht an jeder Meldung, auch an dieser.
 *
 * Genommen ist ihr allein der dritte Weg: das Verdrängen durch eine fremde
 * Meldung.
 *
 * ## Wenn nur noch Meldungen mit Rückweg stehen
 *
 * Dann wächst der Stapel über {@link MAX_TOASTS} hinaus, und das ist die
 * gewollte Seite des Tauschs: Lieber ein Stapel, der einmal fünf Einträge hoch
 * ist, als ein Rückweg, der ohne Zutun verschwindet. Von selbst passiert das
 * nicht — jede solche Meldung setzt eine ausdrückliche Handlung voraus (vier
 * Stellen in der Anwendung), und jede trägt ihren Schließknopf.
 */
function evict(previous: readonly Toast[]): readonly Toast[] {
  let kept = previous;
  while (kept.length >= MAX_TOASTS) {
    const index = kept.findIndex((toast) => !hasAnyAction(toast));
    if (index === -1) return kept;
    kept = [...kept.slice(0, index), ...kept.slice(index + 1)];
  }
  return kept;
}

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const nextId = useRef(1);
  const layer = useRef<HTMLDivElement>(null);

  /**
   * Die jüngste Meldung ist immer sichtbar (B-2 aus T-116).
   *
   * Seit T-118 ist `.toast-layer` eine Rollfläche mit einer Höhe von höchstens
   * einem Bildschirm (`styles/app.css`). Ohne diese Zeile stünde die jüngste
   * Meldung — die einzige, die zur letzten Handlung gehört — unterhalb des
   * sichtbaren Ausschnitts, sobald der Stapel überläuft. Genau dieser Einwand
   * hat in T-108 gegen eine Rollfläche gesprochen; er ist damit beantwortet.
   *
   * `useLayoutEffect` und nicht `useEffect`: Vor der Zeichnung, sonst gäbe es
   * ein Bild, in dem die neue Meldung noch nicht zu sehen ist.
   *
   * Kein Fokusfang und kein Rollen zu einer **älteren** Meldung: Wer dorthin
   * tabuliert, wird vom Browser mitgerollt, und ein Rollen gegen den Willen des
   * Benutzers wäre eine zweite Bewegung ohne Anlaß.
   */
  useLayoutEffect(() => {
    const element = layer.current;
    if (element === null) return;
    element.scrollTop = element.scrollHeight;
  }, [toasts]);

  const dismiss = useCallback((id: number) => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback((input: ToastInput) => {
    const id = nextId.current++;
    setToasts((previous) => {
      const others = input.replaceKey === undefined
        ? previous
        : previous.filter((toast) => toast.replaceKey !== input.replaceKey);
      return [...evict(others), { ...input, id }];
    });
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (title, body) => show(body === undefined ? { tone: "success", title } : { tone: "success", title, body }),
      failure: (title, body, bodyFromService = false) =>
        show(body === undefined ? { tone: "danger", title } : { tone: "danger", title, body, bodyFromService }),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/*
        Genau **eine** Vorlesestelle. Eine zusaetzliche versteckte Kopie haette
        jede Meldung zweimal angesagt — einmal versteckt, einmal sichtbar.
        Die Knoepfe darin bleiben bedienbar; eine Live-Region schliesst
        Bedienelemente nicht aus.
      */}
      <div className="toast-layer" aria-live="polite" ref={layer}>
        <ul className="toast-stack">
          {toasts.map((toast) => (
            /*
              `dismiss` **selbst** und nicht `() => dismiss(toast.id)`: Der
              Abschluß entstünde bei jeder Zeichnung neu, und daran hängt in
              `ToastItem` die Achtsekundenfrist. Siehe dort.
            */
            <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </ul>
      </div>
    </ToastContext.Provider>
  );
}

/**
 * Eine Meldung — und ihre Frist.
 *
 * ## Warum `onDismiss` die Kennung entgegennimmt (T-115)
 *
 * Bis T-118 reichte der Anbieter `() => dismiss(toast.id)` herein. Dieser
 * Abschluß entstand bei **jeder** Zeichnung neu; jede neue oder geschlossene
 * Meldung zeichnet den Anbieter neu, damit wechselte die Kennung der Funktion,
 * damit lief der Aufräumer und der Zeitgeber begann von vorn. Regel 1 im Kopf
 * dieser Datei — „ohne Rückweg schließt die Meldung nach acht Sekunden" —
 * bedeutete in Wahrheit „acht Sekunden nach der letzten Änderung am Stapel":
 * Wer im Sekundentakt arbeitet, sah seine erste Meldung nie verschwinden.
 *
 * Jetzt bekommt `ToastItem` das stabile `dismiss` und ruft es mit der eigenen
 * Kennung. Alle drei Abhängigkeiten stehen damit für die Lebensdauer der
 * Meldung fest, der Zeitgeber läuft genau einmal, und die acht Sekunden
 * gehören der Meldung statt dem Stapel.
 */
function ToastItem({
  toast,
  onDismiss,
}: {
  readonly toast: Toast;
  readonly onDismiss: (id: number) => void;
}) {
  const hasAction = hasAnyAction(toast);
  const id = toast.id;

  useEffect(() => {
    if (hasAction) return;
    const handle = window.setTimeout(() => onDismiss(id), AUTO_DISMISS_MS);
    return () => window.clearTimeout(handle);
  }, [hasAction, id, onDismiss]);

  return (
    <li
      className={cx("toast", `toast--${toast.tone}`)}
      role={toast.tone === "danger" ? "alert" : undefined}
    >
      <span className="toast__icon">
        <Icon name={TONE_ICON[toast.tone]} size={16} />
      </span>
      <div className="grow">
        <p className="toast__title">{toast.title}</p>
        {toast.body === undefined ? null : (
          <p className="toast__body" lang={toast.bodyFromService === true ? "de" : undefined}>
            {toast.body}
          </p>
        )}
        {hasAction ? (
          <div className="toast__action">
            {toast.action === undefined ? null : (
              <Button
                size="sm"
                variant="secondary"
                iconStart="rotate-ccw"
                onClick={() => {
                  toast.action?.onSelect();
                  onDismiss(id);
                }}
              >
                {toast.action.label}
              </Button>
            )}
            {toast.openAction === undefined ? null : (
              <Button
                size="sm"
                variant={toast.action === undefined ? "secondary" : "ghost"}
                onClick={() => {
                  toast.openAction?.onSelect();
                  onDismiss(id);
                }}
              >
                {toast.openAction.label}
              </Button>
            )}
          </div>
        ) : null}
      </div>
      <IconButton
        label={labels().dismissMessage}
        icon="x"
        size="sm"
        onClick={() => {
          toast.onClose?.();
          onDismiss(id);
        }}
      />
    </li>
  );
}
