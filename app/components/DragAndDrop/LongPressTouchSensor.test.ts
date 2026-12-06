import { LongPressTouchSensor } from "./DragAndDropProvider";

/**
 * Starts the sensor for a pointerdown of the given type, as dnd-kit does when
 * the draggable's activator fires.
 *
 * @param pointerType the type of pointer that went down.
 * @returns the start and cancel callbacks given to the sensor.
 */
function press(pointerType: string) {
  const event = new PointerEvent("pointerdown", {
    pointerType,
    clientX: 10,
    clientY: 10,
    isPrimary: true,
  });
  document.body.dispatchEvent(event);

  const onStart = vi.fn();
  const onCancel = vi.fn();
  new LongPressTouchSensor({
    active: "drag-source",
    activeNode: {
      key: "drag-source",
      id: "drag-source",
      node: { current: document.body },
      activatorNode: { current: document.body },
      data: { current: {} },
    },
    event,
    context: { current: {} } as never,
    options: { activationConstraint: { distance: 5 } },
    onStart,
    onCancel,
    onMove: vi.fn(),
    onEnd: vi.fn(),
    onAbort: vi.fn(),
    onPending: vi.fn(),
  });
  return { onStart, onCancel };
}

/**
 * Moves the pointer to the given position.
 *
 * @param x the horizontal position.
 * @param y the vertical position.
 */
function move(x: number, y: number) {
  document.dispatchEvent(
    new PointerEvent("pointermove", { clientX: x, clientY: y })
  );
}

describe("LongPressTouchSensor", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts a touch drag after a long press", () => {
    const { onStart } = press("touch");
    vi.advanceTimersByTime(249);
    expect(onStart).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("cancels a pending touch drag when the finger moves away", () => {
    const { onStart, onCancel } = press("touch");
    move(10, 30);
    expect(onCancel).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(500);
    expect(onStart).not.toHaveBeenCalled();
  });

  it("starts a mouse drag after a short movement, without waiting", () => {
    const { onStart } = press("mouse");
    move(12, 10);
    expect(onStart).not.toHaveBeenCalled();
    move(16, 10);
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});
