import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId, type ScopedThreadRef } from "@t3tools/contracts";
import { useState } from "react";
import { useConversationGroups } from "./conversationGroups";
import { expect, it, vi } from "vite-plus/test";
import { act, render } from "../../../test/render";
import appCss from "../../index.css?inline";
import { WorkspaceTitlebarControls } from "./PanelLayoutControls";
import { ConversationGrid } from "./ConversationGrid";
import { dropThreadContext } from "./threadContextDrag";

const toggle = vi.fn();
function TestControls({ id }: { id: string }) {
  return (
    <header
      data-chat-header={id === "a" ? "" : undefined}
      data-right-panel-tabbar={id !== "a" ? "" : undefined}
      className="drag-region flex h-[var(--workspace-topbar-height)] shrink-0"
    >
      <WorkspaceTitlebarControls
        showMaximizeControl={false}
        rightPanelOpen={false}
        animationsActive={false}
        maximized={false}
        onToggleMaximized={() => {}}
        maximizeShortcutLabel={null}
      >
        <button onClick={() => toggle(id)}>Toggle {id}</button>
      </WorkspaceTitlebarControls>
    </header>
  );
}
vi.mock("../workflows/WorkflowThreadPane", () => ({
  ConnectedThreadPane: ({
    threadRef,
    fullWorkspace,
  }: {
    threadRef: ScopedThreadRef;
    fullWorkspace: boolean;
  }) => (
    <>
      {fullWorkspace && <TestControls id={threadRef.threadId} />}
      <textarea aria-label={scopedThreadKey(threadRef)} />
    </>
  ),
}));

it.each(["columns", "rows"] as const)(
  "progressively splits %s, moves an open thread, and closes the grid",
  async (axis) => {
    const initial = useConversationGroups.getState();
    using cleanup = new DisposableStack();
    cleanup.defer(() => useConversationGroups.setState(initial, true));
    const ref = (id: string) => scopeThreadRef(EnvironmentId.make("local"), ThreadId.make(id));
    const showThread = vi.fn();
    await using screen = await render(
      <>
        <style>{appCss}</style>
        <ConversationGrid
          target={{ kind: "server", threadRef: ref("a") }}
          background={false}
          onShowThread={showThread}
        >
          <TestControls id="a" />
          <div>Main conversation</div>
        </ConversationGrid>
      </>,
    );
    const body = screen.container.querySelector<HTMLElement>("[data-conversation-grid]")!;
    const drop = async (id: string, x: number, y: number) => {
      const rect = body.getBoundingClientRect();
      await act(() => {
        expect(
          dropThreadContext({ x: rect.left + rect.width * x, y: rect.top + rect.height * y }, [
            ref(id),
          ]),
        ).toBe(true);
      });
    };
    await drop("b", axis === "columns" ? 0.85 : 0.5, axis === "columns" ? 0.5 : 0.85);
    const crossSize = axis === "columns" ? "height" : "width";
    const full = body.getBoundingClientRect()[crossSize];
    const sizes = () =>
      [...body.querySelectorAll("section")].map((el) => el.getBoundingClientRect()[crossSize]);
    expect(sizes()).toHaveLength(2);
    expect(sizes().every((size) => Math.abs(size - full) < 2)).toBe(true);
    await drop("c", 0.25, 0.25);
    expect(sizes()).toHaveLength(3);
    expect(sizes().filter((size) => Math.abs(size - full) < 2)).toHaveLength(1);
    expect(sizes().filter((size) => Math.abs(size - full / 2) < 2)).toHaveLength(2);
    await drop("d", 0.75, 0.75);
    const pane = screen.getByRole("textbox", { name: scopedThreadKey(ref("d")) });
    await expect.element(pane).toBeVisible();
    const sections = [...body.querySelectorAll("section")];
    expect(sections).toHaveLength(4);
    expect(new Set(sections.map((s) => s.getBoundingClientRect().top)).size).toBe(2);
    expect(new Set(sections.map((s) => s.getBoundingClientRect().left)).size).toBe(2);
    await pane.fill("draft");
    await drop("d", 0.75, 0.25);
    await expect.element(pane).toHaveValue("draft");
    expect(body.querySelectorAll("section")).toHaveLength(4);
    for (const section of body.querySelectorAll("section")) {
      const controls = section.querySelector("[data-workspace-titlebar-controls]")!;
      const close = section.querySelector('[aria-label="Close pane"]')!;
      const rect = section.getBoundingClientRect();
      expect(controls.getBoundingClientRect().left).toBeGreaterThanOrEqual(rect.left);
      expect(Math.abs(controls.getBoundingClientRect().top - rect.top)).toBeLessThan(1);
      expect(controls.getBoundingClientRect().right).toBeLessThanOrEqual(
        close.getBoundingClientRect().left,
      );
      const header = section.querySelector(".drag-region")!;
      expect(header.getBoundingClientRect().right).toBeLessThanOrEqual(
        close.getBoundingClientRect().left,
      );
      const button = controls.querySelector("button")!;
      await act(() => button.click());
      expect(toggle).toHaveBeenLastCalledWith(button.textContent!.slice(7));
    }
    const closePane = async (id: string) => {
      const section = [...body.querySelectorAll("section")].find((el) =>
        el.textContent?.includes("Toggle " + id),
      )!;
      const index = [...body.querySelectorAll("section")].indexOf(section);
      await screen.getByRole("button", { name: "Close pane" }).nth(index).click();
      expect(
        useConversationGroups
          .getState()
          .groups.flatMap((g) => g.groups.flat())
          .some((p) => p.threadId === id),
      ).toBe(false);
    };
    await closePane(axis === "columns" ? "a" : "b");
    expect(sizes()).toHaveLength(3);
    await closePane("c");
    expect(sizes()).toHaveLength(2);
    await expect.element(pane).toHaveValue("draft");
    await closePane(axis === "columns" ? "b" : "d");
    if (axis === "columns") {
      expect(showThread).toHaveBeenCalledWith(ref("d"));
    } else {
      expect(showThread).not.toHaveBeenCalled();
      expect(sizes()).toHaveLength(0);
      await expect.element(screen.getByText("Main conversation")).toBeVisible();
    }
  },
);

it("reopens either of two saved layouts from any member after rehydration", async () => {
  const initial = useConversationGroups.getState();
  using cleanup = new DisposableStack();
  cleanup.defer(() => useConversationGroups.setState(initial, true));
  const ref = (name: string) => scopeThreadRef(EnvironmentId.make("local"), ThreadId.make(name));
  const first = initial.save(undefined, { columns: true, groups: [[ref("one")], [ref("two")]] });
  initial.rename(first, "Pair");
  initial.save(undefined, { columns: false, groups: [[ref("three"), ref("four")], [ref("five")]] });
  const key = useConversationGroups.persist.getOptions().name!;
  const saved = localStorage.getItem(key)!;
  useConversationGroups.setState({ groups: [], nextId: 1 });
  localStorage.setItem(key, saved);
  await useConversationGroups.persist.rehydrate();
  expect(useConversationGroups.getState().groups.find((g) => g.id === first)?.name).toBe("Pair");
  function Harness() {
    const [id, setId] = useState("one");
    return (
      <>
        <button onClick={() => setId("five")}>Second grid</button>
        <button onClick={() => setId("two")}>First grid</button>
        <ConversationGrid
          target={{ kind: "server", threadRef: ref(id) }}
          background={false}
          onShowThread={(p) => setId(p.threadId)}
        >
          <span>{id}</span>
        </ConversationGrid>
      </>
    );
  }
  await using screen = await render(<Harness />);
  const panes = () => screen.container.querySelectorAll("[data-conversation-pane]");
  expect(panes()).toHaveLength(2);
  await screen.getByRole("button", { name: "Second grid" }).click();
  expect(panes()).toHaveLength(3);
  await expect
    .element(screen.getByRole("textbox", { name: scopedThreadKey(ref("four")) }))
    .toBeVisible();
  await screen.getByRole("button", { name: "First grid" }).click();
  expect(panes()).toHaveLength(2);
  await expect
    .element(screen.getByRole("textbox", { name: scopedThreadKey(ref("one")) }))
    .toBeVisible();
});
