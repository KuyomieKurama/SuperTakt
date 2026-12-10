import { handleRouteLinkClick, href } from "../../app/router";
import { cx } from "../../lib/cx";
import { UNASSIGNED_VIEW } from "./api";
import { assignTexts } from "./assignTexts";

export type TimeArea = "time" | "unassigned";

/**
 * Die zwei Bereiche der Zeiterfassung (A-6.10, AC-14): die Zeiterfassung selbst und „Nicht zugeordnet“.
 *
 * Der Reiter steht **immer** da — auch bei 0. Die Navigation trägt keine Unterpunkte (Entscheidung F4,
 * Commit 4636771), deshalb ist er der dauerhafte Einstieg. Die Zählerblase hat die neutrale Gestalt der
 * Navigation (`nav__badge`) und erscheint nur bei Anzahl > 0; der zugängliche Name nennt die Anzahl immer.
 * `count === null` heißt „noch unbekannt“: Reiter ohne Blase, Name ohne Zahl.
 */
export function TimeTabs({ active, count }: { readonly active: TimeArea; readonly count: number | null }) {
  const text = assignTexts();
  const timeTarget = href("time");
  const unassignedTarget = href("time", undefined, { ansicht: UNASSIGNED_VIEW });

  return (
    <nav className="subtabs" aria-label={text.tabsLabel}>
      <ul className="subtabs__list">
        <li>
          <a
            className={cx("subtab", active === "time" && "subtab--current")}
            href={timeTarget}
            aria-current={active === "time" ? "page" : undefined}
            onClick={(event) => handleRouteLinkClick(timeTarget, event)}
          >
            {text.tabTime}
          </a>
        </li>
        <li>
          <a
            className={cx("subtab", active === "unassigned" && "subtab--current")}
            href={unassignedTarget}
            aria-current={active === "unassigned" ? "page" : undefined}
            aria-label={count === null ? text.tabUnassigned : text.tabUnassignedCount(count)}
            onClick={(event) => handleRouteLinkClick(unassignedTarget, event)}
          >
            {text.tabUnassigned}
            {count === null || count === 0 ? null : (
              <span className="nav__badge subtab__badge" aria-hidden>
                {count}
              </span>
            )}
          </a>
        </li>
      </ul>
    </nav>
  );
}
