import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { XIcon } from "lucide-react";
import { lazy, Suspense, useState, type ReactNode } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import type { ThreadRouteTarget } from "../../threadRoutes";
import {
  useConversationGroups,
  withoutMembers,
  type ConversationPane as Pane,
  type ConversationLayout as Layout,
} from "./conversationGroups";
import { ConversationPaneContext } from "./conversationPaneContext";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

import { useThreadContextDragGhost } from "./threadContextDrag";

const ThreadPane = lazy(async () => ({
  default: (await import("../workflows/WorkflowThreadPane")).ConnectedThreadPane,
}));

type Point = { x: number; y: number };
type Drop = { point: Point; thread: ScopedThreadRef };

// The first split forms two bands. Each band can split once across the other axis.
function destination(layout: Layout | null, bounds: DOMRect, point: Point, moving: boolean) {
  const x = (point.x - bounds.left) / bounds.width;
  const y = (point.y - bounds.top) / bounds.height;
  const columns = layout?.columns ?? Math.abs(x - 0.5) >= Math.abs(y - 0.5);
  let band = (columns ? x : y) >= 0.5 ? 1 : 0;
  const cross = (columns ? y : x) >= 0.5 ? 1 : 0;
  if (
    layout &&
    !moving &&
    layout.groups[band]!.length === 2 &&
    layout.groups[1 - band]!.length === 1
  )
    band = 1 - band;
  const split = layout !== null && (!moving || layout.groups[band]!.length === 2);
  const cell = split ? cross : 0;
  const span = split ? 1 : 2;
  const style = columns
    ? { gridColumn: band + 1, gridRow: `${cell + 1} / span ${span}` }
    : { gridRow: band + 1, gridColumn: `${cell + 1} / span ${span}` };
  return { columns, band, cell, style };
}

function DropGuide({ layout }: { layout: Layout | null }) {
  const drag = useThreadContextDragGhost();
  const gt = useGT();
  if (!drag || drag.count !== 1) return null;
  const hit = document.elementFromPoint(drag.x, drag.y);
  const body = hit?.closest("[data-conversation-grid]");
  if (!body || hit?.closest("[data-thread-context-drop]")) return null;
  const moving = layout?.groups.flat().some((p) => scopedThreadKey(p) === drag.threadKey) ?? false;
  const { style } = destination(layout, body.getBoundingClientRect(), drag, moving);
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-50 grid grid-cols-2 grid-rows-2 gap-1 p-1"
    >
      <div
        style={style}
        className="grid place-items-center rounded-lg border-2 border-primary bg-primary/15"
      >
        <span className="rounded-md bg-background px-3 py-1 text-sm">{gt`Open conversation here`}</span>
      </div>
    </div>
  );
}

export function ConversationGrid({
  target,
  background,
  onShowThread,
  children,
}: {
  target: ThreadRouteTarget;
  background: boolean;
  onShowThread: (ref: Pane) => void;
  children: ReactNode;
}) {
  const gt = useGT();
  const draft = useComposerDraftStore((store) =>
    target.kind === "draft"
      ? (store.getDraftSession(target.draftId) ?? store.getPromotedDraftRedirect(target.draftId))
      : null,
  );
  const route =
    target.kind === "server"
      ? scopedThreadKey(target.threadRef)
      : draft
        ? scopedThreadKey(draft)
        : target.draftId;
  const primary: Pane | null =
    target.kind === "server"
      ? target.threadRef
      : draft
        ? { environmentId: draft.environmentId, threadId: draft.threadId, draftId: target.draftId }
        : null;
  const [attached, setAttached] = useState<{ route: string; bands: Layout["groups"] } | null>(null);
  if (attached && attached.route !== route) setAttached(null);
  const layout = useConversationGroups(
    (state) =>
      state.groups.find((g) =>
        g.groups.some((band) => band.some((p) => scopedThreadKey(p) === route)),
      ) ??
      state.groups.find((g) => attached?.route === route && g.groups === attached.bands) ??
      null,
  );
  const save = useConversationGroups((state) => state.save);
  const panes = layout?.groups.flat();
  function closePane(pane: Pane) {
    if (!layout) return;
    const next = withoutMembers(layout, new Set([scopedThreadKey(pane)]));
    save(layout.id, next);
    if (next) {
      setAttached({ route, bands: next.groups });
      if (scopedThreadKey(pane) === route) onShowThread(next.groups[0][0]!);
    } else {
      setAttached(null);
      const survivor = panes?.find((p) => p !== pane);
      if (survivor && scopedThreadKey(survivor) !== route) onShowThread(survivor);
    }
  }
  const attach = (node: HTMLDivElement) => {
    const onDrop = (event: Event) => {
      const { point, thread: dropped } = (event as CustomEvent<Drop>).detail;
      const thread =
        useConversationGroups
          .getState()
          .groups.flatMap((g) => g.groups.flat())
          .find((p) => scopedThreadKey(p) === scopedThreadKey(dropped)) ?? dropped;
      if (!primary) return;
      const current = layout;
      const groups: [Pane[], Pane[]] = current
        ? [[...current.groups[0]], [...current.groups[1]]]
        : [[], []];
      const same = (p: Pane) => scopedThreadKey(p) === scopedThreadKey(thread);
      const source = groups.find((group) => group.some(same));
      const { columns, band, cell } = destination(
        current,
        node.getBoundingClientRect(),
        point,
        !!source,
      );
      const group = groups[band]!;
      if (!current) {
        if (same(primary)) return;
        groups[1 - band]!.push(primary);
        group.push(thread);
      } else if (source) {
        const index = source.findIndex(same);
        const displaced = group[cell]!;
        group[cell] = source[index]!;
        source[index] = displaced;
      } else if (group.length === 1) {
        group.splice(cell, 0, thread);
      } else {
        group[cell] = thread;
      }
      save(layout?.id, { columns, groups });
      setAttached({ route, bands: groups });
      if (!groups.flat().some((p) => scopedThreadKey(p) === route)) onShowThread(thread);
    };
    node.addEventListener("conversation-grid-drop", onDrop);
    return () => node.removeEventListener("conversation-grid-drop", onDrop);
  };

  return (
    <div
      ref={attach}
      data-conversation-grid={background ? undefined : ""}
      inert={background}
      className="relative flex h-dvh min-w-0 flex-1"
    >
      {panes && layout ? (
        <div className="grid min-h-0 min-w-0 flex-1 grid-cols-2 grid-rows-2 gap-px bg-border">
          {panes.map(
            (pane, i) =>
              pane && (
                <section
                  key={scopedThreadKey(pane)}
                  data-conversation-pane
                  className="relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-background [contain:layout] [--workspace-controls-right:2.25rem] [--workspace-controls-top:0px] [&>[data-slot=sidebar-inset]]:h-full [&_[data-chat-header]]:mr-(--workspace-controls-right) [&_[data-right-panel-tabbar]]:mr-(--workspace-controls-right) [&_[data-right-panel-tabbar]]:pr-28"
                  style={(() => {
                    const band = i < layout.groups[0].length ? 0 : 1;
                    const index = layout.groups[band].indexOf(pane);
                    const cross = layout.groups[band].length === 1 ? "1 / span 2" : index + 1;
                    return layout.columns
                      ? { gridColumn: band + 1, gridRow: cross }
                      : { gridRow: band + 1, gridColumn: cross };
                  })()}
                >
                  <ConversationPaneContext
                    value={scopedThreadKey(pane) === route ? "primary" : "secondary"}
                  >
                    {scopedThreadKey(pane) === route ? (
                      children
                    ) : (
                      <Suspense fallback={null}>
                        <ThreadPane
                          threadRef={pane}
                          {...(pane.draftId ? { draftId: pane.draftId } : {})}
                          fullWorkspace
                        />
                      </Suspense>
                    )}
                  </ConversationPaneContext>
                  {/* Keep the close target outside Electron’s draggable header rectangle. */}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          aria-label={gt`Close pane`}
                          className="absolute top-0 right-1 z-[51] flex h-[var(--workspace-topbar-height)] items-center [-webkit-app-region:no-drag]"
                          onClick={() => closePane(pane)}
                        >
                          <XIcon className="size-7 rounded p-1.5 hover:bg-accent" />
                        </button>
                      }
                    />
                    <TooltipPopup>{gt`Close pane`}</TooltipPopup>
                  </Tooltip>
                </section>
              ),
          )}
        </div>
      ) : (
        children
      )}
      {!background && <DropGuide layout={layout} />}
    </div>
  );
}
