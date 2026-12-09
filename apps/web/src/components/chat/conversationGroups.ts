import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { DraftId } from "../../composerDraftStore";
import { resolveStorage } from "../../lib/storage";

export type ConversationPane = ScopedThreadRef & { draftId?: DraftId };
export type ConversationLayout = {
  columns: boolean;
  groups: [ConversationPane[], ConversationPane[]];
};
export type ConversationGroup = ConversationLayout & {
  id: number;
  name: string;
  collapsed?: boolean;
};

export function withoutMembers(
  layout: ConversationLayout,
  keys: Set<string>,
): ConversationLayout | null {
  const keep = (pane: ConversationPane) => !keys.has(scopedThreadKey(pane));
  const groups: ConversationLayout["groups"] = [
    layout.groups[0].filter(keep),
    layout.groups[1].filter(keep),
  ];
  if (groups.every((band) => band.length)) return { columns: layout.columns, groups };
  const [first, second] = groups.flat();
  return first && second ? { columns: !layout.columns, groups: [[first], [second]] } : null;
}

interface GroupState {
  groups: ConversationGroup[];
  nextId: number;
  save: (id: number | undefined, layout: ConversationLayout | null) => number;
  toggleCollapsed: (id: number) => void;
  rename: (id: number, name: string) => void;
}

export const useConversationGroups = create<GroupState>()(
  persist(
    (set, get) => ({
      groups: [],
      nextId: 1,
      save(id, layout) {
        const current = get();
        const number = id ?? current.nextId;
        const keys = new Set(layout?.groups.flat().map(scopedThreadKey));
        const groups = current.groups.flatMap((group) => {
          if (group.id === number) return layout ? [{ ...group, ...layout }] : [];
          if (!group.groups.some((band) => band.some((p) => keys.has(scopedThreadKey(p)))))
            return [group];
          const remainder = withoutMembers(group, keys);
          return remainder ? [{ ...group, ...remainder }] : [];
        });
        if (id === undefined && layout)
          groups.push({ ...layout, id: number, name: `Group ${number}` });
        set({ groups, nextId: id === undefined && layout ? number + 1 : current.nextId });
        return number;
      },
      toggleCollapsed(id) {
        set((state) => ({
          groups: state.groups.map((group) =>
            group.id === id ? { ...group, collapsed: !group.collapsed } : group,
          ),
        }));
      },
      rename(id, name) {
        const trimmed = name.trim();
        if (trimmed)
          set((state) => ({
            groups: state.groups.map((g) => (g.id === id ? { ...g, name: trimmed } : g)),
          }));
      },
    }),
    {
      name: "t3code:conversation-grids:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
    },
  ),
);
