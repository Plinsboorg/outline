import type { DragSource } from "./DragDropManager";
import { DragDropManager } from "./DragDropManager";

/**
 * Builds a drag source with the given type and drag permission.
 *
 * @param type the type of the dragged item.
 * @param canDrag whether the source can be dragged.
 * @returns the source.
 */
function source(type: string, canDrag: boolean): DragSource {
  return {
    getSpec: () => ({
      type,
      item: () => ({ id: type }),
      canDrag: () => canDrag,
    }),
  } as DragSource;
}

describe("DragDropManager#findSource", () => {
  it("returns the innermost source under the element", () => {
    const manager = new DragDropManager();
    const outer = document.createElement("div");
    const inner = document.createElement("div");
    const label = document.createElement("span");
    outer.appendChild(inner);
    inner.appendChild(label);
    const collection = source("collection", true);
    const doc = source("document", true);
    manager.connectSource(outer, collection);
    manager.connectSource(inner, doc);

    expect(manager.findSource(label)).toEqual({ source: doc, node: inner });
  });

  it("does not fall through to an ancestor when the innermost source cannot be dragged", () => {
    const manager = new DragDropManager();
    const outer = document.createElement("div");
    const inner = document.createElement("div");
    outer.appendChild(inner);
    manager.connectSource(outer, source("collection", true));
    manager.connectSource(inner, source("document", false));

    expect(manager.findSource(inner)).toBeUndefined();
  });
});
