import { msg } from "gt-react";
import { m } from "../../i18n/messages";
import type { ConversationLayout, ConversationPane } from "./conversationGroups";

const splitLabels = {
  columns: [msg("Open on left"), msg("Open on right")],
  rows: [msg("Open on top"), msg("Open on bottom")],
};

const cornerLabels = [
  [msg("Open in top left"), msg("Open in top right")],
  [msg("Open in bottom left"), msg("Open in bottom right")],
] as const;

type Placement = { columns: boolean; band: 0 | 1; cell: 0 | 1; label: string; id: string };
export function gridMenuPlacements(layout: ConversationLayout | null): Placement[] {
  const options: Placement[] = [];
  for (const columns of layout ? [layout.columns] : [true, false]) {
    for (const band of [0, 1] as const) {
      if (layout && layout.groups[band].length !== 1) continue;
      for (const cell of layout ? ([0, 1] as const) : ([0] as const)) {
        const label = layout
          ? cornerLabels[columns ? cell : band][columns ? band : cell]
          : splitLabels[columns ? "columns" : "rows"][band]!;
        options.push({
          columns,
          band,
          cell,
          id: `grid-place:${columns}:${band}:${cell}`,
          label: m(label),
        });
      }
    }
  }
  return options;
}

export function insertGridPane(
  layout: ConversationLayout | null,
  current: ConversationPane,
  pane: ConversationPane,
  placement: Placement,
): ConversationLayout {
  const groups: ConversationLayout["groups"] = layout
    ? [[...layout.groups[0]], [...layout.groups[1]]]
    : [[], []];
  if (!layout) groups[1 - placement.band]!.push(current);
  groups[placement.band].splice(placement.cell, 0, pane);
  return { columns: placement.columns, groups };
}

// Electron's native menu accepts PNGs. Draw the resulting layout with the new pane highlighted.
export function gridPlacementIcon(layout: ConversationLayout | null, p: Placement) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  for (const band of [0, 1] as const) {
    const cells = layout ? layout.groups[band].length + Number(band === p.band) : 1;
    for (let cell = 0; cell < cells; cell++) {
      const x = p.columns ? band * 15 : (cell * 30) / cells,
        y = p.columns ? (cell * 30) / cells : band * 15;
      ctx.fillStyle = band === p.band && cell === p.cell ? "#1299e0" : "#87939d";
      ctx.fillRect(
        x + 2,
        y + 4,
        (p.columns ? 15 : 30 / cells) - 2,
        (p.columns ? 30 / cells : 15) * 0.8 - 2,
      );
    }
  }
  return canvas.toDataURL("image/png");
}
