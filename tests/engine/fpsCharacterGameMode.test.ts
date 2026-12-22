/**
 * The first-person Game Mode: it possesses the same player the TPS mode does,
 * hides that pawn's mesh, and puts the camera at its eyes. Headless — a plain
 * context, a bare camera and one fake character.
 */
import assert from "node:assert/strict";
import { Object3D, PerspectiveCamera, Vector3 } from "three";

import { ActionMap } from "../../engine/input/actionMap";
import { DEFAULT_INPUT_BINDINGS } from "../../engine/input/defaultInputBindings";
import { FPS_GAME_MODE_ID, GAME_MODE_OPTIONS } from "../../src/game/gameModes/catalog";
import {
  DEFAULT_EYE_HEIGHT,
  fpsCharacterGameMode,
  stepEyeHeight,
} from "../../src/game/gameModes/fpsCharacterGameMode";
import { resolveGameMode } from "../../src/game/gameModes/registry";
import type { GameModeContext, InputMode } from "../../src/scene/gameModeTypes";

type Check = (label: string, fn: () => void) => void;

class FakeContext {
  readonly camera = new PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  readonly actions = new ActionMap(DEFAULT_INPUT_BINDINGS);
  readonly object = new Object3D();
  readonly characters: unknown[];
  readonly hidden = new Map<string, boolean>();
  look = { dx: 0, dy: 0 };
  inputMode: InputMode = "game";
  pointerLookMode = "";

  constructor(yawDeg = 0) {
    this.characters = [
      {
        index: 0,
        entityId: "player",
        object: this.object,
        placement: { assetId: "hero", position: [0, 0, 0], rotation: [0, yawDeg, 0] },
        hasCharacterMovement: true,
        isAiControlled: false,
      },
    ];
  }

  setEntityHidden(id: string, hidden: boolean): void {
    this.hidden.set(id, hidden);
  }
  markCameraControlled(): void {}
  consumeLookDelta(): { dx: number; dy: number } {
    const delta = this.look;
    this.look = { dx: 0, dy: 0 };
    return delta;
  }
  getInputMode(): InputMode {
    return this.inputMode;
  }
  setInputMode(mode: InputMode): void {
    this.inputMode = mode;
  }
  setMouseCursorVisible(): void {}
  setPointerLookMode(mode: string): void {
    this.pointerLookMode = mode;
  }
  asContext(): GameModeContext {
    return this as unknown as GameModeContext;
  }
}

function start(context: FakeContext) {
  const session = fpsCharacterGameMode.createSession(context.asContext());
  session.spawnDefaultPawn();
  session.possess();
  return session;
}

export function registerFpsCharacterGameModeTests(check: Check): void {
  check("fps mode: the catalog and the registry agree on the id", () => {
    assert.ok(GAME_MODE_OPTIONS.some((option) => option.id === FPS_GAME_MODE_ID));
    assert.equal(resolveGameMode(FPS_GAME_MODE_ID), fpsCharacterGameMode);
  });

  check("fps mode: the camera sits at the pawn's eyes, facing where the pawn faces", () => {
    const context = new FakeContext(90);
    context.object.position.set(3, 1, -2);
    const session = start(context);
    assert.equal(session.playerState.pawnEntityId, "player");
    assert.equal(context.hidden.get("player"), true);
    assert.equal(context.pointerLookMode, "pointer-lock");
    session.update(1 / 60);
    const { x, y, z } = context.camera.position;
    assert.deepEqual([x, z], [3, -2]);
    assert.ok(Math.abs(y - (1 + DEFAULT_EYE_HEIGHT)) < 1e-9);
    // Pawn yaw 90 faces +x.
    const forward = context.camera.getWorldDirection(new Vector3());
    assert.ok(forward.x > 0.999, `forward ${forward.toArray().join(",")}`);
  });

  check("fps mode: mouse look turns the view and the movement heading, and stops in ui mode", () => {
    const context = new FakeContext();
    const session = start(context);
    const before = session.controlYawForEntity?.("player") ?? NaN;
    context.look = { dx: 100, dy: 100000 };
    session.beforeEngineUpdate?.(1 / 60);
    session.update(1 / 60);
    assert.ok((session.controlYawForEntity?.("player") ?? NaN) < before);
    // Looking straight down is clamped, never flipped.
    const forward = context.camera.getWorldDirection(new Vector3());
    assert.ok(forward.y < -0.9 && forward.y > -1);
    const turned = session.controlYawForEntity?.("player");
    context.inputMode = "ui";
    context.look = { dx: 100, dy: 0 };
    session.beforeEngineUpdate?.(1 / 60);
    assert.equal(session.controlYawForEntity?.("player"), turned);
    assert.equal(session.controlYawForEntity?.("someone-else"), null);
  });

  check("fps mode: stair steps are eased and teleports are not", () => {
    assert.equal(stepEyeHeight(null, 2, 1 / 60), 2);
    const eased = stepEyeHeight(2, 2.18, 1 / 60);
    assert.ok(eased > 2 && eased < 2.18);
    assert.equal(stepEyeHeight(2, 8, 1 / 60), 8);
    assert.equal(stepEyeHeight(2, 2.18, 0), 2);
  });

  check("fps mode: the pawn's mesh comes back when the session ends", () => {
    const context = new FakeContext();
    const session = start(context);
    session.dispose();
    assert.equal(context.hidden.get("player"), false);
    assert.equal(session.playerState.possessed, false);
  });
}
