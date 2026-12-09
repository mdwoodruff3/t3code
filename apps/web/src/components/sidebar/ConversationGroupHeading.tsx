import { useState } from "react";
import { useGT } from "gt-react";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { readLocalApi } from "../../localApi";
import { ChevronRightIcon, Grid2X2Icon, PencilIcon } from "lucide-react";
import { useConversationGroups, type ConversationGroup } from "../chat/conversationGroups";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const selectName = (node: HTMLInputElement | null) => node?.select();

export function ConversationGroupHeading({
  group,
  onOpen,
}: {
  group: ConversationGroup;
  onOpen: () => void;
}) {
  const gt = useGT();
  const [edit, setEdit] = useState<string | null>(null);
  const toggleCollapsed = useConversationGroups((s) => s.toggleCollapsed);
  const rename = useConversationGroups((state) => state.rename);
  const finish = () => {
    if (edit !== null) rename(group.id, edit);
    setEdit(null);
  };
  return (
    <div
      onContextMenu={async (event) => {
        if (edit !== null) return;
        event.preventDefault();
        const source = contextMenuSourceOf(event);
        const bounds = event.currentTarget.getBoundingClientRect();
        const position =
          source === "keyboard"
            ? { x: bounds.left, y: bounds.bottom }
            : { x: event.clientX, y: event.clientY };
        const choice = await readLocalApi()?.contextMenu.show(
          [{ id: "disband-grid", label: gt`Disband group` }],
          position,
          source,
        );
        if (choice === "disband-grid") useConversationGroups.getState().save(group.id, null);
      }}
      className="mx-2 mt-2 flex min-h-7 items-center gap-2 text-xs text-muted-foreground"
    >
      {edit === null ? (
        <>
          <button
            type="button"
            data-sidebar-row={`grid:${group.id}`}
            aria-expanded={!group.collapsed}
            aria-controls={`grid-members-${group.id}`}
            className="flex min-w-0 flex-1 items-center gap-1 rounded text-left font-medium hover:text-foreground"
            onClick={() => toggleCollapsed(group.id)}
          >
            <ChevronRightIcon
              aria-hidden
              className={group.collapsed ? "size-3 shrink-0" : "size-3 shrink-0 rotate-90"}
            />
            <span className="truncate">{group.name}</span>
          </button>
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={gt`Open grid ${{ name: group.name }}`}
                  onClick={onOpen}
                  className="rounded p-1 hover:bg-accent hover:text-foreground"
                >
                  <Grid2X2Icon className="size-3.5" aria-hidden />
                </button>
              }
            />
            <TooltipPopup>{gt`Open grid`}</TooltipPopup>
          </Tooltip>
          <button
            type="button"
            aria-label={gt`Rename ${{ name: group.name }}`}
            onClick={() => setEdit(group.name)}
            className="rounded p-1 hover:bg-accent hover:text-foreground"
          >
            <PencilIcon aria-hidden className="size-3" />
          </button>
        </>
      ) : (
        <input
          aria-label={gt`Group name`}
          className="min-w-0 flex-1 rounded border bg-background px-1 text-foreground"
          ref={selectName}
          value={edit}
          maxLength={80}
          onChange={(e) => setEdit(e.target.value)}
          onBlur={finish}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") setEdit(null);
            if (e.key === "Enter" && !e.nativeEvent.isComposing) finish();
          }}
        />
      )}
    </div>
  );
}
