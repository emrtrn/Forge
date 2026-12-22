/**
 * First-person Game Mode: possesses the same player character the TPS mode does,
 * but looks out of its eyes. The pawn's own mesh is hidden while possessed; the
 * camera sits `eyeHeight` above the pawn's feet and turns with the control
 * rotation, which also steers camera-relative movement.
 *
 * There is deliberately no head bob or sprint shake: a walkthrough is read by
 * people who are new to 3D controls, and both cause motion sickness.
 */
import { cameraProjectionFromComponent } from "@/game/springArmCamera";
import type { CameraProjection } from "@/game/playerCameraManager";
import { RuntimePlayerController } from "@/game/playerController";
import { readCameraComponent } from "@engine/scene/components";
import { DEFAULT_LOOK_AXIS_RATE, forwardFromLookAngles } from "./cameraControl";
import { FPS_GAME_MODE_ID } from "./catalog";
import { resolvePlayerCharacter } from "./tpsCharacterGameMode";
import type {
  GameModeContext,
  GameModeDefinition,
  GameModeSession,
  GameState,
  PlayerControllerDefinition,
  PlayerState,
  RuntimeCharacterRef,
} from "@/scene/gameModeTypes";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/** Eye height of an adult of about 1.75 m, in metres above the feet. */
export const DEFAULT_EYE_HEIGHT = 1.65;
/** How fast the eye follows a height change; softens stair steps. */
export const EYE_HEIGHT_RATE = 14;
/** A larger jump than this in one tick is a teleport: snap instead of easing. */
export const EYE_SNAP_DISTANCE = 1;

const DEFAULT_PROJECTION: CameraProjection = { fov: 65, near: 0.05, far: 500 };

export interface FpsCharacterSessionOptions {
  /** Metres from the pawn's feet to the camera. */
  readonly eyeHeight?: number;
}

/** Eases the eye's world height toward the pawn's, snapping across teleports. Pure. */
export function stepEyeHeight(current: number | null, target: number, deltaSeconds: number): number {
  if (current === null || Math.abs(target - current) > EYE_SNAP_DISTANCE) return target;
  if (!(deltaSeconds > 0)) return current;
  return current + (target - current) * (1 - Math.exp(-EYE_HEIGHT_RATE * deltaSeconds));
}

export class FpsCharacterSession implements GameModeSession {
  readonly playerState: PlayerState;
  readonly gameState: GameState = { elapsedSeconds: 0 };
  protected readonly controller: RuntimePlayerController;
  protected player: RuntimeCharacterRef | null = null;
  private readonly eyeHeight: number;
  private eyeY: number | null = null;

  constructor(
    protected readonly context: GameModeContext,
    controllerDefinition: PlayerControllerDefinition = FPS_PLAYER_CONTROLLER,
    options: FpsCharacterSessionOptions = {},
  ) {
    this.controller = new RuntimePlayerController(controllerDefinition, context);
    this.playerState = this.controller.playerState;
    this.eyeHeight = options.eyeHeight ?? DEFAULT_EYE_HEIGHT;
  }

  spawnDefaultPawn(): void {
    this.player = resolvePlayerCharacter(this.context.characters) ?? null;
    this.controller.setPawn(this.player?.entityId ?? null);
  }

  possess(): void {
    const player = this.player;
    if (!player) return;
    this.controller.possess(player.entityId);
    this.context.setEntityHidden?.(player.entityId, true);
    // Look where the pawn faces: an authored yaw of 0 faces +z, a look yaw of 0 faces -z.
    const yawDeg = player.placement.rotation?.[1] ?? player.placement.rotationYDeg ?? 0;
    this.controller.setControlRotation({ yaw: yawDeg * DEG_TO_RAD + Math.PI, pitch: 0 });
    this.context.markCameraControlled();
  }

  beforeEngineUpdate(deltaSeconds: number): void {
    this.controller.updateControlRotation(deltaSeconds);
  }

  update(deltaSeconds: number): void {
    this.gameState.elapsedSeconds += deltaSeconds;
    this.updateCamera(deltaSeconds);
  }

  controlYawForEntity(entityId: string): number | null {
    return this.controller.controlYawForEntity(entityId);
  }

  getCameraDebug(): {
    readonly controlYawDeg: number | null;
    readonly controlPitchDeg: number | null;
    readonly cameraSource: string | null;
  } {
    const look = this.controller.getControlRotation();
    return {
      controlYawDeg: look.yaw * RAD_TO_DEG,
      controlPitchDeg: look.pitch * RAD_TO_DEG,
      cameraSource: this.controller.cameraManager.cameraSource,
    };
  }

  dispose(): void {
    if (this.player) this.context.setEntityHidden?.(this.player.entityId, false);
    this.controller.unpossess();
  }

  /** Places the camera at the pawn's eye; `blendTimeSeconds` eases in from another view source. */
  protected updateCamera(deltaSeconds: number, blendTimeSeconds = 0): void {
    const player = this.player;
    if (!player) return;
    const { x, y, z } = player.object.position;
    this.eyeY = stepEyeHeight(this.eyeY, y + this.eyeHeight, deltaSeconds);
    const forward = forwardFromLookAngles(this.controller.getControlRotation());
    const { cameraManager } = this.controller;
    cameraManager.setViewTarget(
      {
        source: "first person",
        pose: {
          position: [x, this.eyeY, z],
          target: [x + forward.x, this.eyeY + forward.y, z + forward.z],
        },
        projection: this.projection(player),
      },
      { blendTimeSeconds },
    );
    cameraManager.update(deltaSeconds);
  }

  private projection(player: RuntimeCharacterRef): CameraProjection {
    const camera = player.entity ? readCameraComponent(player.entity) : undefined;
    return camera ? cameraProjectionFromComponent(camera) : DEFAULT_PROJECTION;
  }
}

export const FPS_PLAYER_CONTROLLER: PlayerControllerDefinition = {
  id: "forge.fpsController",
  inputActions: [
    "move-forward",
    "move-back",
    "move-left",
    "move-right",
    "jump",
    "sprint",
    "look-x",
    "look-y",
  ],
  inputMode: "game",
  pointerLookMode: "pointer-lock",
  mouseCursor: "hide",
  lookSensitivity: 0.0022,
  lookAxisRate: DEFAULT_LOOK_AXIS_RATE,
  invertLookY: false,
  possess: "first-input-move-character",
};

export const fpsCharacterGameMode: GameModeDefinition = {
  id: FPS_GAME_MODE_ID,
  displayName: "FPS Character",
  description: "Walks an input-driven character and looks out of its eyes.",
  defaultPawn: {
    id: "forge.fpsPawn",
    kind: "character",
    pawnClassRef: "assets/starter-content/Gameplay/Script_PlayerCharacter.actor.json",
  },
  playerController: FPS_PLAYER_CONTROLLER,
  createSession: (context) => new FpsCharacterSession(context),
};
