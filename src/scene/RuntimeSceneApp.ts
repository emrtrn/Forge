import { OceanWaterController } from "./oceanWaterController";
import { resolveLakeUnderwater } from "@engine/scene/lakeUnderwater";
import { LakeFoamStore } from "./lakeFoamStore";
import { fetchTerrainActorDocument, type TerrainActorDocument } from "./terrainDocument";
import { worldStreamingService, type TerrainStreamingSnapshot } from "./capabilities/worldStreamingModule";
import { worldPartitionService } from "./capabilities/worldPartitionModule";
import { LakeWaterController } from "./lakeWaterController";
import { PuddleWaterController } from "./puddleWaterController";
import { PUDDLE_WIND_NORMAL } from "@engine/scene/puddleWater";
import { lakeQuality } from "@engine/perf/lakeQuality";
import { WaterReflectionRegistry } from "@engine/render-three/waterReflectionRegistry";
import { setMeshCastShadow } from "@engine/render-three/shadowCasting";
import { PuddlePlanarReflections } from "@engine/render-three/puddlePlanarReflections";
import {
  normalizeWorldPartitionSettings,
  streamedLightPeaks,
  worldPartitionCellContents,
  type StreamedLightKind,
} from "@engine/world/worldPartition";
import { assignPooledLight, createPooledLightObject } from "@engine/render-three/lights";
import type { WorldPartitionSnapshot } from "@engine/world/worldPartitionStreaming";
import { StreamedActorStateCache } from "@engine/world/streamedActorState";
import { AssetResidency, type AssetResidencySnapshot } from "@engine/world/assetResidency";
import {
  effectiveViewDistance,
  heightFogOpacityAt,
  isFarViewMode,
  VIEW_DISTANCE_FOG_WARN_OPACITY,
} from "@engine/world/viewDistance";
import { resolveHeightFog } from "@engine/scene/heightFog";
import type { WorldEnvironmentState } from "@engine/environment/environmentResolve";
import { resolveLevelWind } from "@engine/environment/wind";
import { applyMaterialWindSway, createWindSwayGlobalUniforms, materialSways, updateWindSwayUniforms } from "@engine/render-three/windSway";
import { setSceneDepthMode } from "@engine/render-three/depthMode";
import { FOLLOW_SHADOW_HALF_EXTENT, updateSunFollowShadow } from "@engine/render-three/sunFollowShadow";
import { affordableSunCascades, SunCascadeShadow } from "@engine/render-three/sunCascadeShadow";
import { sunCascadeDistance } from "@engine/world/sunCascades";
import { StaticDetailCulling } from "@engine/render-three/staticDetailCulling";
import { hlodCellPlacements, hlodCellSourceHash, type HlodIndex } from "@engine/world/hlod";
import { fetchHlodIndex, HlodProxies, loadHlodGeometry } from "./hlodProxies";
import { setCameraFarOverride } from "@engine/render-three/camera";
import { disposeGltfResources } from "@engine/render-three/gltfModelLoader";
import {
  setTerrainFarTiling,
  setTerrainSelfShadow,
  setTerrainTrackDetailLevels,
  terrainRendererOf,
  terrainTrackDetailStats,
} from "@engine/render-three/terrain/terrainRenderer";
import { setTerrainWaterQuality } from "@engine/render-three/terrain/terrainWater";
import { Box3, BoxGeometry, BufferGeometry, DirectionalLight, Sphere, EdgesGeometry, Float32BufferAttribute, Group, Light as ThreeLight, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshStandardMaterial, Object3D, Raycaster, RepeatWrapping, type Texture, TextureLoader, Vector2, Vector3 } from "three";
import {
  InstancedMesh,
} from "three";
import type {
  AmbientLight,
  Material,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { AssetLoader } from "./assetLoader";
import type { CapabilityModule } from "./capabilities/CapabilityModule";
import { CapabilityRegistry, createCapabilityRegistry } from "./capabilities/capabilityRegistry";
import { createRuntimeContext } from "./capabilities/RuntimeContext";
import { reportUnsupportedCapabilities } from "./capabilityCoverage";
import {
  createGameModuleHost,
  type ForgeGameModule,
  type GameModuleHost,
} from "./ForgeGameModule";
import {
  createRuntimeServiceHost,
  type RuntimeServiceHost,
} from "./capabilities/RuntimeServices";
import {
  characterTransformResetService,
  aiTaskRegistryService,
  behaviorRegistryFactoryService,
  characterAnimationCommandsService,
  characterAnimationHostService,
  vehicleHostService,
  fractureHostService,
  fractureCommandsService,
  deformableHostService,
  deformableCommandsService,
  type FractureDebugSnapshot,
  type DeformableDebugSnapshot,
  terrainDeformationService,
  terrainSurfaceHostService,
  type TerrainDeformationSnapshot,
  gameUiMessageService,
  gameModeProviderService,
  gameplaySaveStateService,
  levelTravelService,
  projectIdentityService,
  saveGameCommandsService,
  assetManifestService,
  characterMovementHostService,
  characterMovementQueryService,
  localizationService,
  aiCommandsService,
  aiDebugService,
  aiHostService,
  audioCommandsService,
  scriptMessageBusService,
  vfxCommandsService,
  vfxHostService,
  skeletonLibraryService,
  splineFollowerDebugService,
  vehicleAiService,
  type VehicleAiDriverDebugState,
  splineRegistrySourceService,
  uiDebugService,
  uiHostService,
  uiPresenterService,
  uiViewModelService,
  worldEnvironmentService,
  type AiNavigationDebugSnapshot,
  type AudioCommands,
  type CharacterMovementQuery,
  type VfxCommands,
  type RuntimeUiPresenter,
  type SaveGameCommands,
} from "./capabilities/runtimeServiceKeys";
import { LoadingOverlay } from "./loadingOverlay";
import { ContentLoadError } from "@engine/assets/contentValidation";
import { LoadProgressTracker, formatLoadDetail } from "@engine/loading/loadProgress";
import { loadRoomLayout } from "./roomLayout";
import { EngineApp } from "@engine/core/EngineApp";
import { AnimationSubsystem } from "@engine/render-three/animationSubsystem";
import { applyLodBias } from "@engine/render-three/distanceLod";
import { ActionMap } from "@engine/input/actionMap";
import { DEFAULT_INPUT_BINDINGS } from "@engine/input/defaultInputBindings";
import { InputSubsystem } from "@engine/input/inputSubsystem";
import {
  BehaviorSubsystem,
  type BehaviorRegistry,
  type ScriptMessageDebugSnapshot,
} from "@engine/behavior/behaviorSubsystem";
import type { AiDebugSnapshot } from "@engine/ai/aiSubsystem";
import { PhysicsSubsystem } from "@engine/physics/physicsSubsystem";
import {
  createPhysicalMaterialSurfaceProvider, NEUTRAL_SURFACE_SAMPLE, resolveSurfaceSample,
} from "@engine/physics/surface/surfaceResponse";
import type { SplinePathFollowerDebugState } from "@engine/scene/splinePathFollower";
import type { AudioBus, AudioPlaybackHandle } from "@engine/audio/audioSubsystem";
import { isAudioBusId, type AudioBusId } from "@engine/audio/audioBus";
import { KeyboardInputSource } from "@/input/keyboardInputSource";
import { GamepadInputSource } from "@/input/gamepadInputSource";
import { TouchInputSource, isTouchLikely } from "@/input/touchInputSource";
import { PointerLookSource } from "@/input/pointerLookSource";
import { PointerButtonSource } from "@/input/pointerButtonSource";
import { PointerCursorSource } from "@/input/pointerCursorSource";
import { consumePlayCameraPose } from "@/play/cameraHandoff";
import type { Aabb3 } from "@engine/movement/characterCollision";
import type { LocomotionInput } from "@engine/movement/locomotionAnimation";
import {
  computePlayerStartSpawn,
  createDefaultPlayerCharacter,
  findPlayerStartTransform,
} from "@engine/gameplay/playerSpawn";
import type {
  GameModeContext,
  GameModeDefinition,
  GameModeSession,
  InputMode,
  PawnDefinition,
  RuntimeCharacterRef,
  RuntimeEntityPick,
} from "./gameModeTypes";
import { loadActiveProject, projectFileUrl, type ActiveProject } from "@/project/ProjectSystem";
import {
  applySceneBackgroundAndAmbient,
  applyEditorMatchedPlayLook,
  buildLandscapeSplineMeshGroup,
  landscapeSplineMeshColliderPrimitive,
  buildSplineInstanceGeneratorGroup,
  disposeSplineGeneratedGroup,
  buildSceneCharacterObject,
  buildSceneEntities,
  buildSceneInstancedModel,
  buildSceneLightObject,
  computeComplexCollisionMeshes,
  type AssetComplexCollisionMesh,
  computeModelLocalBounds,
  computeSceneRoomBounds,
  createSceneCharacterMixer,
  DEFAULT_SCENE_BACKGROUND_COLOR,
  DEFAULT_SCENE_GRAVITY,
  DEFAULT_SCENE_KILL_Z,
  DEFAULT_SCENE_SUN_ID,
  ensureDefaultSceneLights,
  fitDirectionalShadowToBounds,
  invalidateMaterialsForShadowToggle,
  isSceneSunLight,
  beginSceneRuntimeFrameStats,
  readSceneRuntimeStats,
  readSceneRuntimeMemory,
  registerSceneShapeModels,
  resolveSceneWorldSettings,
  DEFAULT_SCENE_LIGHT_COLOR,
  sceneLightItem,
  sceneModelAssetIds,
  startSceneRuntime,
  tagSceneLightRecordIndex,
} from "./SceneRuntimeCore";
import { SceneShell } from "./SceneShell";
import { LevelRuntime } from "./LevelRuntime";
import { AuthoredEnvironment } from "@engine/render-three/authoredEnvironment";
import type { RenderMemoryStats } from "@engine/render-three/renderer";
import type { SubsystemProfileSnapshot } from "@engine/core/subsystemProfiler";
import {
  FrameMetricsMonitor,
  type FrameMetrics,
  type FrameSpikeCounts,
} from "@engine/perf/frameMetrics";
// Type-only: the capture arithmetic and its table belong to the diagnostic
// chunk, not to every shipped frame loop. The shell hands out the raw samples
// and the context it alone knows; whoever armed the capture builds the table.
import type { FrameCaptureContext } from "@engine/perf/frameCapture";
import type { FrameProfileCapture } from "@engine/core/subsystemProfiler";
import { TimeControl } from "@engine/core/timeControl";
import type { GpuSweepOutcome } from "@engine/perf/gpuSweepRunner";
import { buildPerfWitness, serializePerfWitness } from "@engine/perf/perfWitness";
// The timer queries, the step plan and the scene restoration live in one place
// because the editor viewport runs the same sweep; see `gpuSweepSession`.
import { GpuSweepSession } from "./gpuSweepSession";
import type { GpuFrameStats } from "@engine/perf/gpuTimer";
import {
  applyQualityToPostProcess,
  defaultGraphicsPreferences,
  effectiveDevicePixelRatio,
  isQualityLevel,
  resolveQualitySettings,
  type GraphicsPreferences,
  type QualityExtensions,
  type QualityLevel,
  type QualitySettings,
} from "@engine/perf/qualityProfiles";
import {
  calibrateFromMeasurement,
  suggestStartingQualityLevel,
  type ConcreteQualityLevel,
  type HardwareHintInputs,
} from "@engine/perf/hardwareHints";
import {
  classifyBottleneck,
  type BottleneckResult,
} from "@engine/perf/bottleneckClassifier";
import {
  AdaptiveQualityController,
  type AdaptiveChangeRecord,
} from "@engine/perf/adaptiveQuality";
import { evaluatePerfBudget } from "@engine/perf/perfBudget";
import type { LightObjectRecord } from "@engine/render-three/lights";
import { attachActorLight } from "@engine/render-three/lights";
import {
  applyPostProcessToneMapping,
  createPostProcessAntialiasPass,
  createPostProcessEffectPasses,
  hasPostProcessEffectPasses,
  PostProcessPipeline,
  resolvePostProcess,
} from "@engine/render-three/postProcess";
import {
  applyProbeEnvMapToObject,
  assignProbeEnvMapMaterial,
  bakeSphereReflectionCapture,
  disposeSphereReflectionCaptureBake,
  resolveSphereReflectionCapture,
  selectNearestReflectionCapture,
  type SphereReflectionCaptureBake,
  type SphereReflectionCaptureRenderItem,
} from "@engine/render-three/reflectionCapture";
import {
  createReflectionPlaneObject,
  disposeReflectionPlaneObject,
  resolveReflectionPlane,
  type ReflectionPlaneObject,
  type ReflectionPlaneRenderItem,
} from "@engine/render-three/reflectionPlane";
import {
  landscapeLitFragmentSamplers,
  createWorldTerrainObject,
  disposeLandscapeObject,
  landscapeSplineMeshAssetIds,
  LANDSCAPE_DEFAULT_LAYERS,
  resolveLandscape,
  setWorldTerrainFarTint,
  updateLandscapeLod,
  type LandscapeLayerTexture,
  type LandscapeObject,
} from "@engine/render-three/landscape";
import { FoliageRenderBinding } from "@engine/render-three/foliage";
import type { WorldTerrainDocument } from "@engine/terrain/terrainLoader";
import { validateTerrainTile } from "@engine/terrain/terrainLoader";
import { prepareTerrainSplineMeshSource } from "@engine/terrain/terrainSplineMeshes";
import { splineCollisionCells, streamedSplineCollisionGeneratorIds, trimeshCellParts } from "@engine/scene/splineCollisionCells";
import type { WorldGridDef } from "@engine/world/worldGrid";
import { prepareTerrainRiverWaterSource } from "@engine/terrain/terrainRiverWater";
import { terrainTilePath } from "@engine/terrain/terrainTypes";
import {
  landscapeColliderActorId, worldTerrainActorPosition, worldTerrainColliderEntities, worldTerrainExtent, worldTerrainPlacementIssues,
} from "@engine/terrain/worldTerrainActor";
import {
  createTerrainSurfaceProvider, TerrainSurfaceSampler, worldTerrainSurfaceSource,
} from "@engine/terrain/terrainSurface";
import { forEachHeightfieldTriangle } from "@engine/physics/heightfieldStatic";
import type { LayoutFoliageData } from "@engine/scene/foliage";
import { fetchFoliageCell, loadFoliageData, loadFoliageSidecar, loadFoliageTypesForData } from "./foliageLoader";
import { FoliageCellStreaming } from "./foliageCellStreaming";
import { ProceduralFoliageRing, type ProceduralFoliageRuleSource, type ProceduralFoliageTerrain } from "./proceduralFoliageRing";
import { createFoliageCellGenerator, type FoliageCellGenerator } from "./foliageCellGenerator";
import { FoliageImpostorCache } from "./foliageImpostorCache";
import { tileKey } from "@engine/terrain/terrainTypes";
import {
  createEmptyMeshPaintData,
  type LayoutMeshPaintData,
  type LayoutMeshPaintPlacement,
} from "@engine/scene/meshPaint";
import { loadMeshPaintData } from "./meshPaintLoader";
import {
  createReflectiveSurfaceObject,
  disposeReflectiveSurfaceObject,
  resolveReflectiveSurface,
  type ReflectiveSurfaceObject,
  type ReflectiveSurfaceRenderItem,
} from "@engine/render-three/reflectiveSurface";
import {
  createRuntimeBlockingVolumeObject,
  disposeBlockingVolumeObject,
  resolveBlockingVolume,
  type BlockingVolumeObject,
  type BlockingVolumeRenderItem,
} from "@engine/render-three/blockingVolume";
import {
  createSplineObject,
  disposeSplineObject,
  type SplineObject,
} from "@engine/render-three/spline";
import { splineDeformMeshColliderPrimitive } from "@engine/render-three/splineDeformMesh";
import { normalizeSplineGenerators, resolveSplineDeformMeshGenerator } from "@engine/scene/splineGenerator";
import { readRotation, readScale } from "@engine/scene/transform";
import { createSplineRegistry, type SplineQuery, type SplineRegistry } from "@engine/scene/splineRegistry";
import {
  advanceForgeMaterialAnimations,
  collectMaterialStats,
  convertUnlitModelMaterialsToLit,
  isRenderableMesh,
} from "@engine/render-three/materials";
import {
  applyEulerDegrees,
  colliderBoxFromBounds,
  composePlacementMatrix,
  composeTransformMatrix,
  setFixedMatrix,
} from "@engine/render-three/transforms";
import type {
  LayoutActorInstance,
  LayoutCharacter,
  LayoutLightActor,
  LayoutPlacement,
  LayoutSplineActor,
  LayoutBlockingVolume,
  LayoutLandscape,
  LayoutReflectionPlane,
  LayoutReflectiveSurface,
  LayoutSphereReflectionCapture,
  RoomLayout,
  Vec3,
} from "@engine/scene/layout";
import {
  blockingVolumeEntityForIndex,
  characterEntityId,
  instanceEntityForPlacement,
  instanceEntityId,
  roomLayoutToSceneDocument,
  type ColliderTransformSource,
} from "@engine/scene/legacyRoomLayoutAdapter";
import { actorInstanceEntityId, actorInstanceToEntity, actorInstanceTransform } from "@engine/scene/actorInstance";
import { createSaveEntityKeys, rekeyEntries } from "@engine/persistence/saveEntityKeys";
import { normalizeActorScriptDef, type ActorScriptDef } from "@engine/scene/actorScript";
import { createCharacterSceneObject, entityCharacterItem, tintedMaterial } from "@engine/render-three/models";
import { isMarkerAssetId, shapeAssetCollisionDef } from "@engine/scene/shapes";
import { loadAssetCollision } from "@/scene/assetCollisionLoader";
import { loadAssetDeformable } from "@/scene/assetDeformableLoader";
import type { AssetDeformableDef } from "@engine/physics/deformable/deformableTypes";
import { createVehicleAssetLoader, resolveActorVehicleAssets, withVehicleOverrides } from "@/scene/vehicleAssetLoader";
import {
  applyAssetUvwMapping,
  loadAssetUvw,
  type AssetUvwDef,
} from "@/scene/assetUvwLoader";
import { loadForgeMaterial, loadForgeMaterialLayer } from "@/scene/materialAssets";
import {
  applyMaterialSlotOverrides,
  assignedMaterialSlotIds,
  hasAssignedMaterialSlots,
  loadAssetMaterialSlots,
  resolveMeshMaterialSlots,
  type AssetMaterialSlotsDef,
} from "@/scene/assetMaterialSlotsLoader";
import { assetPath, assetRecordById, assetType, isModelAssetType, type AssetManifest } from "@engine/assets/manifest";
import {
  createRiverWaterObject,
  disposeRiverWaterObject,
  resolveRiverWater,
  type RiverWaterObjectLike,
} from "@engine/render-three/riverWater";
import { UiViewModelStore, type UiFieldValue } from "@engine/ui/uiViewModel";
import type { WorldUiDebugSnapshot } from "@/ui/WorldUiSubsystem";
import { LocaleRegistry, normalizeUiLocaleTable } from "@engine/ui/uiLocale";
import {
  collectSaveState,
  type GameSaveState,
  type SavedPlayerTransform,
  type SavedVehicleState,
} from "@engine/persistence/saveGameState";
import { createLocalStorageAdapter } from "@engine/persistence/saveGameStore";
import {
  UserSettingsStore,
  defaultUserSettings,
  type UserSettings,
} from "@engine/persistence/userSettingsStore";
import { RuntimeTravelCoordinator } from "./runtimeTravelCoordinator";
import { RuntimeActorSpawnCoordinator } from "./runtimeActorSpawnCoordinator";
import {
  buildGameModeDebugSnapshot,
  buildPerfMemorySnapshot,
  buildSceneCostSnapshot,
  buildUiDebugSnapshot,
  tagSceneSource,
  type AudioBudgetReadout,
  type DrawingBufferSnapshot,
  type SceneCostObject,
  type SceneCostSnapshot,
} from "./runtimeDebugSnapshot";
// Re-exported: the overlay formatters have always imported the `?debug`
// snapshot shapes from this shell, and both are still read through it.
export type { AudioBudgetReadout, DrawingBufferSnapshot };
import type { AssetCollisionDef, PhysicalMaterialDef } from "@engine/scene/collision";
import {
  assetCollisionDefHasCollider,
  complexAsSimpleAssetIds,
  resolvePhysicalMaterial,
} from "@engine/scene/collision";
import {
  COLLIDER_COMPONENT,
  readAIControllerComponent,
  readCharacterMovementComponent,
  readColliderComponent,
  readLightComponent,
  readRenderableMeshComponent,
  readScriptActorComponent,
  readTransformComponent,
  TRANSFORM_COMPONENT,
  VEHICLE_COMPONENT,
} from "@engine/scene/components";
import type { ColliderComponent, ColliderPrimitive, ColliderShape, TransformComponent } from "@engine/scene/components";
import type { Entity, EntityComponentData, EntityId } from "@engine/scene/entity";
import type { VehicleWheelState } from "@engine/physics/vehicle/vehicleTypes";
import type { SceneDocument } from "@engine/scene/sceneDocument";
import type { VfxDebugSnapshot } from "@engine/render-three/vfxSubsystem";

/**
 * Live gameplay readout for the `?debug` overlay: the active Game Mode, the pawn
 * it possessed, and that pawn's movement state (mode + grounded + velocity). Fields
 * are null when nothing is possessed (e.g. the default camera mode) or the pawn
 * carries no CharacterMovement / has not reported locomotion yet.
 */
export interface GameModeDebugSnapshot {
  /** Active Game Mode display name (or "—" before one resolves). */
  gameMode: string;
  /** Possessed pawn entity id, or null when nothing is possessed. */
  possessed: string | null;
  /** Possessed pawn's authored CharacterMovement mode, or null. */
  movementMode: string | null;
  /** Whether the possessed pawn rests on the floor, or null when unknown. */
  grounded: boolean | null;
  /** Possessed pawn's vertical velocity (units/s, up positive), or null. */
  velocityY: number | null;
  /** Possessed pawn's planar speed this tick (units/s), or null. */
  planarSpeed: number | null;
  /** Possessed pawn's world position, or null when nothing is possessed. */
  position: readonly [number, number, number] | null;
  /** Controller yaw in degrees, when the active mode owns control rotation. */
  controlYawDeg: number | null;
  /** Controller pitch in degrees, when the active mode owns control rotation. */
  controlPitchDeg: number | null;
  /** Current camera source, e.g. an authored SpringArm or fallback follow config. */
  cameraSource: string | null;
  /** Current runtime input mode. */
  inputMode: InputMode;
}

/**
 * Live UI-host readout for the `?debug` overlay: the mounted HUD, the active
 * screen stack (bottom → top) and the ViewModel store's current fields. Lets an
 * author confirm which widget is up and watch bound values change in place.
 */
export interface UiDebugSnapshot {
  /** Mounted HUD widget name, or null when none. */
  hud: string | null;
  /** Active screen widget names, bottom → top. */
  screens: string[];
  /** ViewModel store fields as path-sorted `[path, value]` pairs. */
  fields: Array<[string, UiFieldValue]>;
  /** Active UI locale, or null when the scene authors no localization tables. */
  locale: string | null;
  /** Accessibility audit findings across the mounted HUD + screens. */
  audit: string[];
  /** World-space UI billboards: mounted + on-screen counts. */
  world: WorldUiDebugSnapshot;
}

/**
 * Memory readout for the `?debug` overlay: GPU resource counts (always present)
 * plus the JS heap when the browser exposes `performance.memory` (Chrome-only).
 */
export interface PerfMemorySnapshot {
  render: RenderMemoryStats;
  /** `performance.memory.usedJSHeapSize` in bytes, or null off Chrome. */
  jsHeapBytes: number | null;
  /** `performance.memory.jsHeapSizeLimit` in bytes, or null off Chrome. */
  jsHeapLimitBytes: number | null;
}

/**
 * Adaptive quality state for the `?debug` overlay (Faz 6, §13): the player's
 * chosen profile, whether adaptive is on, how many transient reduction rungs are
 * currently layered over the base, and the most recent automatic change + age.
 */
export interface AdaptiveDebugSnapshot {
  qualityLevel: QualityLevel;
  adaptiveEnabled: boolean;
  reductionDepth: number;
  lastChange: { record: AdaptiveChangeRecord; ageSeconds: number } | null;
}

/** Active-gameplay seconds before the one-time startup measurement pass fires
 * (Faz 4): long enough that the 5 s frame-time window has aged past load/shader
 * warm-up spikes, short enough to settle the profile early. */
const STARTUP_CALIBRATION_SECONDS = 12;

/** K5: how long an unowned cell-streamed model stays loaded before it is freed. */
const MODEL_EVICT_DELAY_MS = 30_000;
/** Near plane of far view mode on GPUs without reversed-Z (OPEN_WORLD_PLAN K7). */
const FAR_VIEW_FALLBACK_NEAR = 0.5;
const PERSISTENT_MODEL_OWNER = "persistent";
/**
 * Per-frame budget for adding a live cell's static placements to physics and
 * behavior, in units: one simple collider ≈ 30 µs, a complex-as-simple trimesh
 * ≈ 6 units (spike S0), so ≈ 4 ms a frame. Boot/restore preparation is unbudgeted.
 */
const STATIC_BUILD_BUDGET = 130;
const STATIC_TRIMESH_WEIGHT = 6;
/**
 * Upper bound per streamed light kind. Every pooled light costs every lit pixel
 * (forward rendering) whether lit or parked, so a level whose peak exceeds this
 * warns and leaves the excess dark rather than growing every shader.
 */
const LIGHT_POOL_CAP = 16;
const STREAMED_LIGHT_KINDS: readonly StreamedLightKind[] = ["point", "spot", "pointShadow", "spotShadow"];

function streamedLightKind(light: { type: string; castShadow?: boolean }): StreamedLightKind {
  const type = light.type === "spot" ? "spot" : "point";
  return light.castShadow === true ? `${type}Shadow` : type;
}

/** A cell's static placements once built: render batches and the entities they own. */
interface StaticCellBatch {
  group: Group;
  meshes: InstancedMesh[];
  probeMaterials: Material[];
  /** `overrideObjectKey` per placement in the batch. */
  keys: string[];
}

interface StaticCellState {
  batches: StaticCellBatch[];
  volumes: BlockingVolumeObject[];
  /** Pooled lights this cell's lights borrowed, returned on unload. */
  lights: { kind: StreamedLightKind; record: LightObjectRecord }[];
  /** Entities still waiting for the per-frame budget, in activation order. */
  pending: Entity[];
  /** Entities in physics, behavior and modules. */
  added: Entity[];
  /** Authored pose per entity, to tell a moved simulated body on unload. */
  authored: Map<string, { position: Vec3; rotation: Vec3 }>;
}

function staticEntityWeight(entity: Entity): number {
  const primitives = readColliderComponent(entity)?.primitives;
  return primitives?.some((primitive) => primitive.shape === "trimesh") ? STATIC_TRIMESH_WEIGHT : 1;
}

/** One static trimesh body from deformed spline chunks (world-space vertices), or null without triangles. */
function splineTrimeshEntity(id: string, name: string, chunks: readonly Group[]): Entity | null {
  const vertices: Vec3[] = [];
  const indices: number[] = [];
  for (const chunk of chunks) {
    const primitive = splineDeformMeshColliderPrimitive(chunk);
    if (!primitive) continue;
    const offset = vertices.length;
    vertices.push(...primitive.vertices);
    indices.push(...primitive.indices.map((entry) => entry + offset));
  }
  if (indices.length < 3) return null;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const vertex of vertices) {
    min[0] = Math.min(min[0], vertex[0]); min[1] = Math.min(min[1], vertex[1]); min[2] = Math.min(min[2], vertex[2]);
    max[0] = Math.max(max[0], vertex[0]); max[1] = Math.max(max[1], vertex[1]); max[2] = Math.max(max[2], vertex[2]);
  }
  const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const collider: ColliderComponent = {
    shape: "box",
    size,
    isStatic: true,
    isSensor: false,
    primitives: [{ shape: "trimesh", size, vertices, indices }],
  };
  return {
    id,
    name,
    components: {
      [TRANSFORM_COMPONENT]: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      [COLLIDER_COMPONENT]: collider as unknown as EntityComponentData,
    },
  };
}

function partitionCellOwner(key: string): string {
  return `cell:${key}`;
}

/**
 * Whether a cell-streamed actor's mesh may be freed with its cell (K5 v1). Pawns,
 * characters and vehicles stay pinned: they can outlive their cell (possessed
 * pawn, driven car) or come alive ahead of it (a save restore boards the car
 * synchronously), and their animation/vehicle state keeps the model's data.
 */
function actorModelStreams(def: ActorScriptDef, entity: Entity): boolean {
  return def.parentClass === "actor" && entity.components[VEHICLE_COMPONENT] === undefined;
}

/** Rolling-window size (frames) for the profiler when it runs only for adaptive
 * classification (§7.3): ~1 s at 60 FPS — small, since the classifier reads
 * seconds-scale trends, not per-frame detail. */
const ADAPTIVE_PROFILER_WINDOW_FRAMES = 60;

/** How often the adaptive controller is ticked (Faz 6). It reasons over
 * seconds-scale trends, so ~2×/s is ample and keeps the per-frame cost off the
 * hot path — the frame-time `metrics()` percentile sort runs only on this cadence
 * (accumulated delta is passed through, so cooldown/stable timers stay accurate). */
const ADAPTIVE_TICK_INTERVAL_SECONDS = 0.5;

/**
 * Receives one frame's raw region samples plus the context only the shell
 * knows (scene clock, and from F4 the time controls). Deliberately raw: the
 * decomposition and the table it feeds live in the diagnostic chunk.
 */
export type FrameCaptureConsumer = (
  capture: FrameProfileCapture,
  context: FrameCaptureContext,
) => void;

/** One wheel's ground for `?debug`: physical material id ("neutral", "air"), its response, and its sinkage. */
export interface VehicleSurfaceDebugWheel {
  surface: string;
  frictionSlipScale: number;
  rollingResistance: number;
  /** Virtual sink into the soft track (m), {@link VehicleWheelState.sinkDepth}. */
  sinkDepth: number;
  /** Engine impulse share the tyre could not transfer (0..1), {@link VehicleWheelState.tractionSlip}. */
  tractionSlip: number;
}

export interface TerrainTrackDetailSnapshot {
  nodes: number;
  levels: number;
}

export interface VehicleSurfaceDebugSnapshot {
  vehicle: string;
  wheels: readonly VehicleSurfaceDebugWheel[];
}

export interface RuntimeStatsApp {
  onFrame: ((deltaMs: number) => void) | null;
  getRenderStats(): { drawCalls: number; triangles: number };
  getScriptMessageDebugSnapshot(): ScriptMessageDebugSnapshot;
  /** Optional: AI controllers + blackboards for the `?debug` overlay. */
  getAiDebugSnapshot?(): AiDebugSnapshot;
  /** Optional: AI path-following (waypoints, replans, stalls) for the `?debug` overlay. */
  getAiNavigationDebugSnapshot?(): AiNavigationDebugSnapshot;
  /** Optional: runtime Generic Spline followers for the `?debug` overlay. */
  getSplinePathFollowerDebugSnapshot?(): readonly SplinePathFollowerDebugState[];
  getVehicleAiDebugSnapshot?(): readonly VehicleAiDriverDebugState[];
  /** Optional: present on the runtime app, absent on the editor SceneApp. */
  getGameModeDebugSnapshot?(): GameModeDebugSnapshot;
  getTerrainStreamingSnapshot?(): TerrainStreamingSnapshot | null;
  /** Optional: the possessed vehicle's per-wheel ground response; null when not driving. */
  getVehicleSurfaceSnapshot?(): VehicleSurfaceDebugSnapshot | null;
  /** Optional: the runtime track field; null while no deformable terrain is loaded. */
  getTerrainDeformationSnapshot?(): TerrainDeformationSnapshot | null;
  /** Optional: fracture state; null when the module is off. */
  getFractureSnapshot?(): FractureDebugSnapshot | null;
  /** Optional: dent state; null when the module is off. */
  getDeformableSnapshot?(): DeformableDebugSnapshot | null;
  /** Optional: terrain CDLOD nodes refined inside the track window, and the quality's detail levels. */
  getTerrainTrackDetailSnapshot?(): TerrainTrackDetailSnapshot;
  /** Optional: the live World Environment (clock, season, weather); null when the level has none. */
  getWorldEnvironmentSnapshot?(): WorldEnvironmentState | null;
  getWorldPartitionSnapshot?(): (WorldPartitionSnapshot & {
    models?: AssetResidencySnapshot;
    statics?: { cells: number; pending: number };
    lights?: { used: number; capacity: number };
  }) | null;
  /** Optional: present on the runtime app, absent on the editor SceneApp. */
  getUiDebugSnapshot?(): UiDebugSnapshot;
  /** Optional: windowed frame-time stats (avg / P95 / spikes) — always on in runtime. */
  getFrameMetricsSnapshot?(): FrameMetrics;
  /** Optional: GPU-side frame time when `?debug` has timer queries, else null. */
  getGpuFrameStats?(): GpuFrameStats | null;
  /** Optional: stall tallies (>33/50/100 ms) over the same frame-time window. */
  getFrameSpikeCounts?(): FrameSpikeCounts;
  /** Optional: the drawing buffer being shaded — the only per-pixel-cost input. */
  getDrawingBufferSnapshot?(): DrawingBufferSnapshot;
  /**
   * Optional: what a render pass walks, plus shadow casters by scene source.
   * Sampled on the overlay's own cadence, never per frame — a full traversal
   * charged to every frame becomes part of the cost it exists to explain.
   */
  getSceneCostSnapshot?(): SceneCostSnapshot;
  /** Optional: the shared voice budget, or null when nothing measures one. */
  getAudioBudgetSnapshot?(): AudioBudgetReadout | null;
  /**
   * Optional: arms a one-frame CPU capture, delivered at the end of the next
   * frame. Absent on a shell that profiles nothing, which is why the panel's
   * capture button only appears where there is something to capture.
   */
  armFrameCapture?(consume: FrameCaptureConsumer): void;
  /**
   * Optional: the pause holders and speed multiplier, for the panel's speed
   * picker. Absent on a shell with no time control of its own.
   */
  /**
   * Optional: runs the GPU A/B sweep, reporting once it finishes or fails.
   * Absent on a shell with no GPU timing of its own.
   */
  startGpuSweep?(consume: (outcome: GpuSweepOutcome) => void): void;
  getTimeControl?(): TimeControl;
  /** Optional: per-subsystem tick timing when `?debug` profiling is on, else null. */
  getSubsystemProfileSnapshot?(): SubsystemProfileSnapshot | null;
  /** Optional: live bottleneck classification (Faz 5) for the `?debug` overlay. */
  getBottleneckSnapshot?(): BottleneckResult | null;
  /** Optional: adaptive quality state (Faz 6) for the `?debug` overlay quality/last lines. */
  getAdaptiveDebugSnapshot?(): AdaptiveDebugSnapshot;
  /** Optional: GPU/JS memory counters for the `?debug` memory readout. */
  getPerfMemorySnapshot?(): PerfMemorySnapshot;
  /** Optional: live VFX runtime counts (active instances / alive particles / pool). */
  getVfxDebugSnapshot?(): VfxDebugSnapshot;
}

export interface RuntimeSceneAppOptions {
  readonly scriptMessageTraceLimit?: number;
  /** `?debug`: logs boot/travel load timing + asset counts to the console. */
  readonly debug?: boolean;
  /** Optional fork-owned Phase 7 content-quality settings (never authored layout data). */
  readonly qualityExtensions?: QualityExtensions;
  /** Optional fork override for asynchronous runtime-actor spawn dispatch. */
  readonly spawnBudgetPerFrame?: number;
  /**
   * Opt-in Layer 2 capability modules, in the order they should run. Injected by
   * the composition root (`main.ts`) so a fork changes its runtime behavior set
   * without editing this shell. Omitted means "no extra capabilities": the
   * Layer 1 level content still builds in full.
   */
  readonly capabilities?: readonly CapabilityModule[];
  /**
   * Whether the shell loads the active project's default level by itself during
   * construction (the historic behavior, kept for direct `new RuntimeSceneApp`
   * users). `createForgeRuntime` sets this to false: the factory lets the fork
   * register its game module first, then drives the load through
   * {@link RuntimeSceneApp.loadLevel}.
   */
  readonly autoLoadLevel?: boolean;
  /**
   * Layer 3 game modules, registered before the capabilities attach so a module
   * may publish services a Layer 2 module reads while starting. Injected by the
   * composition root (`createForgeRuntime`); `useGameModule` adds later ones.
   */
  readonly gameModules?: readonly ForgeGameModule[];
}

/**
 * The shell's own frame regions (F1).
 *
 * Ids are technical and English by template rule, and they are *this shell's*
 * regions — not a taxonomy the engine imposes. A fork that adds a phase to its
 * loop declares its own id beside these; nothing here has to be edited for a
 * new region to appear in the readout.
 *
 * The subsystem block is not among them: it declares itself as `engine` from
 * inside {@link SubsystemRegistry}, with every subsystem as its child.
 */
const FRAME_REGION_SPAWN = "spawn";
const FRAME_REGION_QUALITY = "quality";
const FRAME_REGION_CAPABILITIES = "capabilities";
const FRAME_REGION_GAME_MODE = "gameMode";
const FRAME_REGION_GAME_MODULES = "gameModules";
const FRAME_REGION_UI = "ui";
const FRAME_REGION_AUDIO_LISTENER = "audioListener";
const FRAME_REGION_DEBUG_WIRES = "debugWires";
const FRAME_REGION_WITNESS = "perfWitness";
const FRAME_REGION_ENVIRONMENT = "environment";
const FRAME_REGION_FOLIAGE = "foliage";
const FRAME_REGION_TERRAIN = "terrain";
const FRAME_REGION_MATERIALS = "materials";
const FRAME_REGION_RENDER = "render";

/** The pause the sweep takes. Its own, so finishing releases only its own. */
const GPU_SWEEP_TIME_HOLDER = "gpu-sweep";

/**
 * How often the machine-readable witness is written to the canvas.
 *
 * Sampled, never per frame: serialising a JSON blob into a DOM attribute
 * sixty times a second would make the observation a measurable part of what
 * is being observed. Matches the cadence the overlay repaints at, and the one
 * `tools/perf/browserPerfHarness.mjs` reads at.
 */
const PERF_WITNESS_INTERVAL_MS = 500;

/** Fallback for a runtime with no game module: no script id resolves. */
const EMPTY_BEHAVIOR_REGISTRY: BehaviorRegistry = { get: () => undefined };

/**
 * Upper bound on the pre-gameplay shader warm-up. Past this the level starts and
 * any remaining programs compile on first use — a stutter, not a stuck boot.
 */
const SHADER_WARMUP_TIMEOUT_MS = 15_000;

/**
 * How long a mid-play terrain hold may last before the loading overlay covers
 * it. Short holds (a fast car brushing the streaming edge) stay a brief freeze;
 * a teleport into unloaded terrain shows "Loading terrain" instead.
 */
const TERRAIN_HOLD_OVERLAY_DELAY_MS = 200;

/** Compact one-line reason for a failed asset load (for the load-progress detail). */
function describeLoadError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "load failed";
}

export class RuntimeSceneApp implements RuntimeStatsApp {
  private readonly sceneShell: SceneShell;
  private readonly levelRuntime: LevelRuntime;
  /** Layer 2 modules registered for this runtime; empty until a fork opts in. */
  private readonly capabilities: CapabilityRegistry;
  /** Layer 3 game modules; empty until a fork calls `use` (via `createForgeRuntime`). */
  private readonly gameModules: GameModuleHost;
  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly engineApp = new EngineApp();
  private readonly animationSubsystem = new AnimationSubsystem();
  private readonly inputActions = new ActionMap(DEFAULT_INPUT_BINDINGS);
  private readonly inputSubsystem = new InputSubsystem(this.inputActions);
  private readonly physicsSubsystem = new PhysicsSubsystem({ backend: "rapier" });
  /**
   * Attachment surface the Layer 2 modules were given: it owns the tick-slot
   * ordering of every engine subsystem (shell-owned and module-owned alike) and
   * the shared services the two sides resolve each other through.
   */
  private readonly runtimeServices: RuntimeServiceHost;
  /**
   * The play surface handed to the behavior layer. It resolves the audio
   * capability per call, so a runtime without one turns every scripted
   * `playSound` into a no-op instead of failing to construct.
   */
  private readonly behaviorAudioBus: AudioBus = {
    playOneShot: (clipId, options) => this.audioCommands()?.bus.playOneShot(clipId, options),
    play: (clipId, options) =>
      this.audioCommands()?.bus.play(clipId, options) ?? silentAudioPlayback(clipId),
  };
  private readonly keyboardInput = new KeyboardInputSource(this.inputActions);
  /** Gamepad → action-map bridge (poll-only, fed once per frame in the loop). */
  private readonly gamepadInput = new GamepadInputSource(this.inputActions);
  /** On-screen touch controls (virtual move stick + look pad + buttons); null until mounted. */
  private touchInput: TouchInputSource | null = null;
  /** Reusable scratch vectors for the per-frame spatial-audio listener update. */
  private readonly listenerPos = new Vector3();
  private readonly listenerDir = new Vector3();
  private readonly pointerLook: PointerLookSource;
  private readonly pointerButtons: PointerButtonSource;
  /** Pointer position + wheel bridge, for modes that steer from the cursor. */
  private readonly pointerCursor: PointerCursorSource;
  /** Scratch raycaster for the Game Mode entity-pick bridge (click selection). */
  private readonly pickRaycaster = new Raycaster();
  /** Scratch NDC point reused by every pick, so selection allocates nothing. */
  private readonly pickPoint = new Vector2();
  private readonly behaviorSubsystem: BehaviorSubsystem;
  private frameHandle = 0;
  private lastTime = 0;
  /** Frame-time telemetry (avg / P95 / spikes) — stays on in production for the
   * adaptive quality controller; fed the raw pre-clamp rAF delta (plan §3.1). */
  private readonly frameMetrics = new FrameMetricsMonitor();
  /** Skips one frame-time sample after the tab regains focus (drops the rAF
   * catch-up delta so a visibility change is not miscounted as a spike). */
  private skipFrameMetricSample = false;
  /**
   * GPU-side frame timing and the A/B sweep that uses it. Constructed always
   * (it touches nothing until enabled) but only *enabled* under `?debug`, and
   * only where the browser exposes timer queries — so it stays silent on a
   * shipping frame and on Safari. The CPU profiler says how long issuing the
   * frame took; this says how long executing it took, and only the two together
   * name the bound.
   */
  private readonly gpuSweepSession: GpuSweepSession;
  /** Active runtime quality profile. Defaults to Ultra so behaviour is identical
   * to the pre-quality-layer runtime until a profile is applied (Principle #2:
   * this only ever gates authored effects down, never writes layout data). */
  private qualitySettings: QualitySettings = resolveQualitySettings("ultra");
  /** Fork-provided Phase 7 content scaling; template profiles deliberately omit it. */
  private qualityExtensions: QualityExtensions = {};
  /** Adaptive quality controller (Faz 6). Owns the player's profile as its base
   * ceiling and layers transient runtime reductions over it (never persisted,
   * never above the ceiling). Constructed once the profile is resolved in the
   * constructor; the frame loop ticks it via {@link tickAdaptiveQuality}. */
  private adaptiveController!: AdaptiveQualityController;
  /** Seconds accumulated toward the next adaptive controller tick (Faz 6). */
  private adaptiveTickAccumulator = 0;
  /** Active-gameplay seconds accumulated toward the one-time startup measurement
   * calibration (Faz 4). `null` once calibration is done or not pending, so the
   * update tick does nothing after the single pass. */
  private startupCalibrationElapsed: number | null = null;
  private activeProject: ActiveProject | null = null;
  private assetLoader: AssetLoader | null = null;
  private layout: RoomLayout | null = null;
  private activeLevelPath: string | null = null;
  /** Placement-scoped vertex colors authored in Scene Editor's Mesh Paint Mode. */
  private meshPaintData: LayoutMeshPaintData = createEmptyMeshPaintData();
  /** Owns Level Travel: the travel state machine + async teardown/rebuild loop (P2.2). */
  private readonly travelCoordinator: RuntimeTravelCoordinator;
  /** Owns runtime actor spawning: the spawn id counter + spawn orchestration (P2.4). */
  private readonly spawnCoordinator: RuntimeActorSpawnCoordinator;
  private collisionDefs = new Map<string, AssetCollisionDef>();
  /** Enabled deformable sidecars of placed assets; their placements render as clones (Faz 7). */
  private deformableDefs = new Map<string, AssetDeformableDef>();
  /** Render-mesh triangle data for `complexAsSimple` assets (static trimesh collider). */
  private complexCollisionMeshes = new Map<string, AssetComplexCollisionMesh>();
  private models = new Map<string, GLTF>();
  private convertedUnlitMaterials = 0;
  private instanceGroups = new Map<string, Group>();
  private instanceMeshes = new Map<string, InstancedMesh[]>();
  /**
   * Where each instanced placement renders, keyed by `overrideObjectKey(assetId,
   * placementIndex)` (merged-level index). A batch may hold a subset of an
   * asset's placements, so its slot is not always the placement index.
   */
  private readonly instanceSlots = new Map<string, { meshes: InstancedMesh[]; slot: number }>();
  /** Render objects of module-owned dynamic bodies, posed by the physics transform sink. */
  private readonly dynamicRenderObjects = new Map<string, Object3D>();
  /**
   * Instanced-static placements a `collectible` behavior has collected, keyed by
   * `overrideObjectKey(assetId, placementIndex)`. The per-frame instance-transform
   * sink re-writes an instance's matrix, so a one-shot collapse would reappear;
   * this set keeps the collected slot collapsed every frame instead.
   */
  private readonly collectedInstances = new Set<string>();
  /** Level-owned splines, indexed once for gameplay queries without render coupling. */
  private splineRegistry: SplineRegistry = createSplineRegistry();
  /** Optional `?debug` sampled-line views; regular Play never creates these resources. */
  private splineDebugObjects: SplineObject[] = [];
  /** Runtime InstancedMesh outputs authored by generic spline generators. */
  private splineGeneratedGroups: Group[] = [];
  /** Static physics entities emitted by opt-in spline deform-mesh collision. */
  private splineColliderEntities: Entity[] = [];
  /** Asset manifest (with `.assets`), cached once the scene begins loading. */
  private assetManifest: AssetManifest | null = null;
  private readonly textureLoader = new TextureLoader();
  /** Loaded material override assets, cached by material id. */
  private readonly materialCache = new Map<string, Material>();
  /** Level wind shared by swaying foliage and static meshes (Faz 6, 6b). */
  private readonly windSwayUniforms = createWindSwayGlobalUniforms();
  /** In-flight material loads, deduped by material id. */
  private readonly materialLoads = new Map<string, Promise<Material | undefined>>();
  /** Per-asset default material slots (`*.materials.json` sidecars). */
  private readonly assetMaterialSlots = new Map<string, AssetMaterialSlotsDef>();
  /** Cloned override mesh per overridden placement, keyed by `assetId:placementIndex`. */
  private readonly instanceOverrideObjects = new Map<string, Object3D>();
  /** Baked PMREM cache per Sphere Reflection Capture, by index (null = hidden / unbaked). */
  private reflectionCaptureBakes: (SphereReflectionCaptureBake | null)[] = [];
  /** Per-asset materials cloned to carry a probe envMap; disposed on rebuild. */
  private readonly instanceProbeMaterials = new Map<string, Material[]>();
  /** Planar Reflection (mirror) reflectors built from `layout.reflectionPlanes`. */
  private reflectionPlaneObjects: ReflectionPlaneObject[] = [];
  /** Solid grey-box meshes for `renderInGame` Blocking Volumes (collision is separate). */
  private blockingVolumeObjects: BlockingVolumeObject[] = [];
  /** Textured reflective-surface meshes built from `layout.reflectiveSurfaces`. */
  private reflectiveSurfaceObjects: ReflectiveSurfaceObject[] = [];
  /** InstancedMesh foliage batches painted onto the level (Foliage Mode). */
  private foliageBinding: FoliageRenderBinding | null = null;
  /** Partitioned level: painted foliage cells streamed around the camera. */
  private foliageCellStreaming: FoliageCellStreaming | null = null;
  /** Landscape foliage rules grown in a ring around the camera (OPEN_WORLD_PLAN Faz 6 F3). */
  private proceduralFoliageRing: ProceduralFoliageRing | null = null;
  private foliageCellGenerator: FoliageCellGenerator | null = null;
  /** Far billboard atlases (baked once per mesh for the level). */
  private foliageImpostors: FoliageImpostorCache | null = null;
  /** The World Terrain documents the renderer draws (live tiles when streamed), by actor id. */
  private readonly worldTerrainDocuments = new Map<string, WorldTerrainDocument>();
  /** Chunked terrain meshes built from `layout.landscapes`. */
  private landscapeObjects: LandscapeObject[] = [];
  /** Landscape sidecar data by actor id, kept for the River Water pass. */
  /** Paint-layer surface response per Landscape actor id; only terrains with a physical material layer. */
  private readonly terrainSurfaceSamplers = new Map<string, TerrainSurfaceSampler>();
  /** Live river-water ribbons, and the planar reflections they share. */
  private riverWaterObjects: RiverWaterObjectLike[] = [];
  private riverWaterBuild = 0;
  private lakes: LakeWaterController | null = null;
  private puddles: PuddleWaterController | null = null;
  private oceans: OceanWaterController | null = null;
  private readonly riverFoam = new LakeFoamStore();
  private riverFoamAborter = new AbortController();
  private readonly waterReflections = new WaterReflectionRegistry();
  private readonly puddleReflections = new PuddlePlanarReflections(this.waterReflections);
  private readonly riverWaterTextures = new Map<string, Texture>();
  /** Base-color textures loaded for landscape paint-layer splatting; disposed on scene rebuild. */
  private landscapeLayerTextures: Texture[] = [];
  /** Static collider entities generated from collidable runtime landscapes. */
  private landscapeColliderEntities: Entity[] = [];
  /** Render host per generated landscape collider entity, for Play collision debug wires. */
  private readonly landscapeColliderObjects = new Map<string, Object3D>();
  private characterObjects: Object3D[] = [];
  private characterRefs: RuntimeCharacterRef[] = [];
  private lightObjects: LightObjectRecord[] = [];
  /** Entities flattened from placed Actor Script instances (`layout.actors`). */
  private actorEntities: Entity[] = [];
  /** Boot-only model inputs include far actors without registering them as live. */
  private placedActorModelEntities: Entity[] = [];
  private placedActorClasses: ActorScriptDef[] = [];
  private worldPartitionLive = false;
  /** Entity id -> layout actor index of every cell-streamed actor in this level. */
  private partitionActorIndexById = new Map<string, number>();
  /**
   * World Partition cell of each streamed source entity (actors and static
   * placements), so a module can tie what it spawned to the cell that owns it.
   */
  private partitionCellByEntityId = new Map<string, string>();
  /** Fracture host listeners told when a partition cell unloads. */
  private readonly cellUnloadedListeners = new Set<(key: string) => void>();
  /** Where moved bodies/cars were left when their cell unloaded (in memory + save). */
  private readonly streamedActorStates = new StreamedActorStateCache();
  /**
   * Model ownership (K5). Every model the runtime uses outside cell streaming is
   * pinned under `persistent`; only plain cell-streamed actors' meshes are owned
   * by their cell (`cell:<key>`) and freed 30 s after the prefetch ring drops them.
   */
  private readonly modelResidency = new AssetResidency({
    load: (id) => this.loadResidentModel(id),
    evict: (id) => this.evictResidentModel(id),
  }, { evictDelayMs: MODEL_EVICT_DELAY_MS, now: () => performance.now() });
  private readonly residentModels = new Map<string, GLTF>();
  private readonly pinnedModelIds = new Set<string>();
  /** Mesh asset ids per partition cell, for actors whose model streams with the cell. */
  private partitionCellModelIds = new Map<string, string[]>();
  /** Entity ids of streamed actors whose mesh is cell-owned rather than pinned. */
  private streamedModelActorIds = new Set<string>();
  /** No eviction while a level builds: its loads may still be joining a pending model. */
  private modelEvictionPaused = true;
  /** Cell-streamed static placements (`group`/`placement` into layout.instances) per cell. */
  private partitionStaticCells = new Map<string, { group: number; placement: number }[]>();
  /**
   * Spline id → segment index → cell, for splines whose segmented road
   * collision streams with World Partition cells (`splineCollisionCells`).
   */
  private partitionSplineSegmentCells = new Map<string, Map<number, string>>();
  /** Cells holding streamed spline collision. */
  private partitionSplineCells = new Set<string>();
  /** The partition's main grid while this level streams by cell; null without a partition. */
  private partitionGrid: WorldGridDef | null = null;
  /** Per cell, the spline collision trimeshes it adds while loaded (filled when splines build). */
  private partitionSplineEntities = new Map<string, Entity[]>();
  /** `overrideObjectKey` of every cell-streamed placement: never part of the eager build. */
  private streamedPlacementKeys = new Set<string>();
  /** Assets with at least one cell-streamed placement. */
  private streamedStaticAssetIds = new Set<string>();
  /** Cell-streamed blocking volumes (indices into layout.blockingVolumes) per cell. */
  private partitionVolumeCells = new Map<string, number[]>();
  private streamedVolumeIndices = new Set<number>();
  /** Cell-streamed point/spot lights (indices into layout.lights) per cell. */
  private partitionLightCells = new Map<string, number[]>();
  private streamedLightIndices = new Set<number>();
  /** How many pooled lights of each kind the level can need at once (S1 bound). */
  private lightPoolPeaks: Record<StreamedLightKind, number> | null = null;
  /** Parked pooled lights by kind; borrowed ones live in their cell's state. */
  private readonly lightPools = new Map<StreamedLightKind, LightObjectRecord[]>();
  private lightPoolCapacity = 0;
  private lightPoolExhaustedWarned = false;
  /** Cells whose statics are built; boot cells wait in bootStaticCells for the scene document. */
  private readonly liveStaticCells = new Map<string, StaticCellState>();
  private bootStaticCells: string[] = [];
  /** UVW sidecars by asset, applied again whenever a streamed model is (re)adopted. */
  private readonly assetUvwDefs = new Map<string, AssetUvwDef>();
  /** Live actor entities keyed by entity id (`actor:<n>` and runtime `spawned:<n>`). */
  private readonly actorEntityById = new Map<string, Entity>();
  /** Rendered object per actor entity id (absent for mesh-less logic actors). */
  private readonly actorObjects = new Map<string, Object3D>();
  /**
   * Collider debug wireframe per actor entity id: a green box traced around the
   * actual (scale-baked) physics collider, so scaling a placed actor visibly
   * scales its collider in Play. Suppressed by the Collider component's
   * `hideInGame` flag; updated each frame from {@link PhysicsSubsystem.colliderDebugBox}.
   */
  private readonly colliderDebugWires = new Map<string, LineSegments>();
  /**
   * Authored MeshRenderer local scale per actor entity id, multiplied into the
   * placement scale on every transform sync so a class's visual scale survives
   * the per-frame override (the sync writes the placement scale, which omits it).
   */
  private readonly actorMeshScales = new Map<string, Vec3>();
  /** Resolved `*.actor.json` classes, cached by classRef across instances. */
  private readonly actorClassCache = new Map<string, ActorScriptDef>();
  private readonly rawActorClassCache = new Map<string, ActorScriptDef>();
  private readonly loadVehicleAsset = createVehicleAssetLoader();
  private localBounds = new Map<string, Box3>();
  private sun: DirectionalLight | null = null;
  private ambientLight: AmbientLight | null = null;
  /**
   * The authored environment singletons (sky dome, Sky Light capture, fog,
   * clouds). Shared with the editor shell rather than reimplemented here — see
   * the header of `engine/render-three/authoredEnvironment.ts` for the three
   * places the two copies had already drifted.
   */
  private readonly environment: AuthoredEnvironment;
  private postProcessPipeline: PostProcessPipeline | null = null;
  private cameraViewTouched = false;
  /** Latest per-entity locomotion snapshot a behavior reported (read by the Game Mode). */
  private readonly locomotionReports = new Map<string, LocomotionInput>();
  private readonly interactionPromptElement: HTMLDivElement;
  private activeInteractionPromptEntityId: string | null = null;
  /** The active Game Mode session driving camera/possession this Play boot. */
  private gameModeSession: GameModeSession | null = null;
  /**
   * The Game Mode resolved for this Play boot (built-in registry mode, or a
   * project `gameMode` Actor Script). Resolved once (it may load a class file),
   * then reused by the spawn and session-start steps.
   */
  private activeGameMode: GameModeDefinition | null = null;
  private gravityY = DEFAULT_SCENE_GRAVITY[1];
  private killZ = DEFAULT_SCENE_KILL_Z;
  /** Authored `worldSettings.viewDistance` of the open level (Faz 7), before the quality multiplier. */
  private authoredViewDistance: number | null = null;
  /**
   * Far view mode (Faz 7b): the effective view distance exceeds
   * `FAR_VIEW_MODE_THRESHOLD`, so the scene renders through a float32-depth
   * composer target with reversed-Z (or a raised near plane without it).
   */
  private farViewMode = false;
  private warnedNoReversedDepth = false;
  private readonly followShadowForward = new Vector3();
  /** Cascaded sun shadow (Faz 7c2); created on first use. */
  private sunCascades: SunCascadeShadow | null = null;
  /** The level sun's authored `cascadedShadows`. */
  private sunCascadedShadows = false;
  private warnedSunCascadeBudget = false;
  /**
   * Small-object distance culling of static placements (Faz 7e), only in open
   * world levels (World Partition on or a view distance set); null elsewhere.
   */
  private staticDetailCulling: StaticDetailCulling | null = null;
  /** HLOD proxies of inactive cells within the view distance (Faz 7f); null without an index. */
  private hlodProxies: HlodProxies | null = null;
  private readonly pawnRespawnTransforms = new Map<string, TransformComponent>();
  /** Consumer for the next frame's CPU capture; see {@link armFrameCapture}. */
  private armedFrameCapture: FrameCaptureConsumer | null = null;
  /** Pause holders and the speed multiplier; see {@link TimeControl}. */
  private readonly timeControl = new TimeControl();
  /** Milliseconds until the next witness sample; only advanced under `?debug`. */
  private perfWitnessDueInMs = 0;
  /**
   * Optional fork-supplied witness fields (unit counts, a match clock, …).
   * Set through {@link setPerfWitnessExtra}; never overwrites a template field.
   */
  private perfWitnessExtra: (() => Record<string, number | string | boolean | null>) | null =
    null;
  /**
   * Simulation milliseconds since the loop started — a clock that stops when
   * the world does. For the things that animate off an absolute time rather
   * than a delta; it is not the wall clock and must not be used as one.
   */
  private simulationClockMs = 0;
  private inputMode: InputMode = "ui";
  /** ViewModel-lite store backing UI `{ "bind": "path" }` props (e.g. `player.speed`). */
  private readonly uiStore = new UiViewModelStore();
  /** Loaded UI localization tables + active locale; null when the scene authors none. */
  private localeRegistry: LocaleRegistry | null = null;
  /** Slotless user preferences (audio mix, locale); null when storage is unavailable. */
  private userSettingsStore: UserSettingsStore | null = null;
  private userSettings: UserSettings = defaultUserSettings();
  /** Boot/travel model-load progress (P4); drives the loading overlay + `loading.*` fields. */
  private readonly loadProgress = new LoadProgressTracker();
  /** Full-screen loading overlay shown during boot + level travel; null with no DOM host. */
  private loadingOverlay: LoadingOverlay | null = null;
  /** Frame time the current terrain hold began, or null while nothing is held. */
  private terrainHoldSinceMs: number | null = null;
  /** True while the loading overlay is shown by a mid-play terrain hold (not boot/travel). */
  private terrainHoldOverlay = false;
  /** `?debug`: logs load timing + asset counts. */
  private readonly debug: boolean;
  /** performance.now() at the current load's start, for the `?debug` timing readout. */
  private loadStartMs = 0;

  onFrame: ((deltaMs: number) => void) | null = null;

  private readonly applyEntityTransformToRender = (
    entityId: string,
    transform: TransformComponent,
  ): void => {
    // Module-owned dynamic bodies (fracture chunks): position + rotation only;
    // the module set the object's scale when it built it.
    const dynamicObject = this.dynamicRenderObjects.get(entityId);
    if (dynamicObject) {
      dynamicObject.position.set(transform.position[0], transform.position[1], transform.position[2]);
      applyEulerDegrees(dynamicObject, transform.rotation);
      return;
    }
    const instance = parseInstanceEntityId(entityId);
    if (instance) {
      this.syncInstanceTransform(instance.assetId, instance.placementIndex, transform);
      return;
    }

    const actorObject = this.actorObjects.get(entityId);
    if (actorObject) {
      if (!actorObject) return;
      actorObject.position.set(transform.position[0], transform.position[1], transform.position[2]);
      applyEulerDegrees(actorObject, transform.rotation);
      // Re-apply the class's MeshRenderer scale: the synced transform carries only
      // the placement scale, so without this the per-frame override would reset a
      // shrunk/grown character to full size.
      const meshScale = this.actorMeshScales.get(entityId) ?? [1, 1, 1];
      actorObject.scale.set(
        transform.scale[0] * meshScale[0],
        transform.scale[1] * meshScale[1],
        transform.scale[2] * meshScale[2],
      );
      return;
    }

    const index = parseCharacterEntityIndex(entityId);
    if (index === null) return;
    const object = this.characterObjects[index];
    if (!object) return;
    object.position.set(transform.position[0], transform.position[1], transform.position[2]);
    applyEulerDegrees(object, transform.rotation);
    object.scale.set(transform.scale[0], transform.scale[1], transform.scale[2]);
  };

  private readonly syncEntityTransform = (entityId: string, transform: TransformComponent): void => {
    this.applyEntityTransformToRender(entityId, transform);
    this.physicsSubsystem.setEntityTransform(entityId, transform);
    // Perception reads entity transforms, so a write made outside the solver has
    // to reach the AI capability too — resolved per call, absent when it is off.
    this.runtimeServices.resolve(aiCommandsService)?.updateEntityTransform(entityId, transform);
  };

  constructor(canvas: HTMLCanvasElement, options: RuntimeSceneAppOptions = {}) {
    this.debug = options.debug ?? false;
    this.sceneShell = new SceneShell(canvas, {
      backgroundColor: DEFAULT_SCENE_BACKGROUND_COLOR,
    });
    this.renderer = this.sceneShell.renderer;
    applyEditorMatchedPlayLook(this.renderer);
    this.scene = this.sceneShell.scene;
    this.camera = this.sceneShell.camera;
    this.gpuSweepSession = new GpuSweepSession({
      renderer: this.renderer,
      scene: this.scene,
      renderStats: () => this.getRenderStats(),
      sceneSeconds: () => this.engineApp.sceneSeconds,
      postProcessActive: () => this.postProcessPipeline !== null,
      windSwayActive: () => (this.foliageBinding?.swayingGroupCount() ?? 0) > 0 || [...this.materialCache.values()].some(materialSways),
      // The sweep holds the world still for the duration under its own holder,
      // because an A/B across several seconds only means anything if the two
      // sides are the same scene. Rendering carries on — that is the whole
      // measurement. A pause the game was already holding is left as found.
      hold: () => this.timeControl.pause(GPU_SWEEP_TIME_HOLDER),
      release: () => this.timeControl.resume(GPU_SWEEP_TIME_HOLDER),
    });
    this.capabilities = createCapabilityRegistry(options.capabilities ?? []);
    this.runtimeServices = createRuntimeServiceHost({
      syncEntityTransform: this.syncEntityTransform,
    });
    // Shell-owned services the modules bind to loosely. Both are read at call
    // time, so they stay correct across level rebuilds (the spline registry is
    // replaced per level) and do not constrain module start order.
    this.runtimeServices.provide(splineRegistrySourceService, () => this.splineRegistry);
    this.runtimeServices.provide(scriptMessageBusService, {
      subscribe: (type, handler) => this.behaviorSubsystem.subscribeScriptMessage(type, handler),
      emit: (type, source, payload, target) =>
        this.behaviorSubsystem.emitScriptMessage(type, source, payload, target),
    });
    // Locale tables are shared by widget text and dialogue subtitles, so the
    // shell owns them (it also persists the player's locale choice) and whichever
    // capability needs them first triggers the load.
    this.runtimeServices.provide(localizationService, {
      ensureLoaded: async () => {
        if (!this.localeRegistry) this.localeRegistry = await this.loadUiLocaleRegistry();
      },
      registry: () => this.localeRegistry,
      resolveSubtitle: (key) => this.localeRegistry?.resolveOptional(key),
    });
    // The project loads asynchronously, so this is a getter: a module that
    // namespaces persisted data by project reads it when it first needs it.
    this.runtimeServices.provide(
      projectIdentityService,
      () => this.activeProject?.manifest.name ?? null,
    );
    // Capturing/restoring a save reads live game-mode, character and behavior
    // state, which is shell-owned; the save capability owns only slots + storage.
    this.runtimeServices.provide(gameplaySaveStateService, {
      capture: () => this.collectCurrentSaveState(),
      restore: (request) => {
        const keys = createSaveEntityKeys(this.layout?.actors ?? []);
        const gone = new Set<string>();
        const toRuntime = (saved: string): string | null => {
          const entityId = keys.toRuntime(saved);
          if (entityId === null) gone.add(saved);
          return entityId;
        };
        const drivingVehicleId = request.drivingVehicleId ? toRuntime(request.drivingVehicleId) : null;
        this.behaviorSubsystem.applyPersistentStateSnapshot(rekeyEntries(request.persistentState, toRuntime));
        // Broken objects first: the car and the pawn are then placed in the world as it was saved.
        this.runtimeServices.resolve(fractureCommandsService)?.restoreState(rekeyEntries(request.destructibles, toRuntime));
        this.runtimeServices.resolve(deformableCommandsService)?.restoreState(rekeyEntries(request.deformables, toRuntime));
        // The car the player was driving must exist to be boarded, loaded cell or not.
        if (drivingVehicleId) this.activateStreamedActor(drivingVehicleId);
        const restoredVehicles = this.applySavedVehicles(rekeyEntries(request.vehicles, toRuntime));
        if (gone.size > 0) console.warn(`[save] actors no longer in this level: ${[...gone].join(", ")}`);
        if (request.player) this.applySavedPlayerTransform(request.player, restoredVehicles);
        if (drivingVehicleId) this.applySavedVehicleRide(drivingVehicleId);
      },
    });
    this.runtimeServices.provide(levelTravelService, (levelPath) =>
      this.travelCoordinator.enqueueLevelTravel(levelPath),
    );
    this.runtimeServices.provide(uiViewModelService, this.uiStore);
    // Read at call time: the manifest only exists once the project has loaded.
    this.runtimeServices.provide(assetManifestService, async () =>
      this.assetLoader ? await this.assetLoader.loadManifest() : null,
    );
    // What the UI capability needs back from the shell: the input edge, the
    // input-mode switch a screen forces, the canvas size and the reserved
    // widget-message chain.
    this.runtimeServices.provide(uiHostService, {
      menuPressed: () => this.inputActions.pressed("menu"),
      onScreenStackChange: (depth) => this.handleUiScreenStackChange(depth),
      viewportSize: () => ({
        width: this.renderer.domElement.clientWidth,
        height: this.renderer.domElement.clientHeight,
      }),
      resolveEntityPosition: (entityId, target) =>
        this.resolveEntityWorldPosition(entityId, target),
      handleReservedMessage: (message) => this.handleReservedUiMessage(message),
    });
    this.environment = new AuthoredEnvironment({
      scene: this.scene,
      renderer: this.renderer,
      camera: () => this.camera,
      resolveSunActor: () => this.sunLightActor(),
      // Rebinding matters here for the same reason it does in the editor: the
      // global env that a probe's boundary blend fades toward just changed. The
      // guard is not an optimisation — the rebind rebuilds every instanced model,
      // and the initial build reaches this before any probe has been baked.
      onEnvironmentChanged: () => {
        if (this.eligibleProbeBakes().length > 0) this.applyRuntimeReflectionCaptureEnvMaps();
      },
    });
    this.levelRuntime = new LevelRuntime({
      mode: "runtime",
      environmentRender: {
        fitSunShadow: () => this.fitSunShadowToScene(),
        applyBackgroundAndAmbient: () => this.applyBackgroundAndAmbient(),
        applySky: () => this.environment.applySky(this.layout),
        applyReflectionEnvironment: () => this.environment.applyReflection(this.layout, true),
        applyPostProcess: () => this.applyRuntimePostProcess(),
        applyFog: () => this.environment.applyFog(this.layout),
        applyClouds: () => this.environment.applyClouds(this.layout),
      },
      reflectionObjects: {
        buildReflectionCaptures: () => this.buildRuntimeReflectionCaptures(),
        buildReflectionPlanes: () => this.buildRuntimeReflectionPlanes(),
        buildReflectiveSurfaces: () => this.buildRuntimeReflectiveSurfaces(),
      },
      worldGeometry: {
        buildBlockingVolumes: () => this.buildRuntimeBlockingVolumes(),
        buildSplines: () => this.buildRuntimeSplines(),
        buildLandscapes: () => this.buildRuntimeLandscapes(),
        buildRiverWaters: () => this.buildRuntimeRiverWaters(),
        buildFoliage: () => this.buildRuntimeFoliage(),
      },
      coreContent: {
        loadModels: async () => {
          const loader = this.assetLoader;
          const layout = this.layout;
          if (!loader || !layout) throw new Error("Runtime level content is not ready to load models.");
          this.setLoadingStatus("Loading models");
          const expectedModelIds = await this.collectExpectedModelIds();
          this.loadProgress.clear();
          this.loadProgress.expectAll(expectedModelIds);
          // Merge, not replace: spawn-range streamed actors adopted their
          // cell-owned models while the partition was prepared.
          this.storeModels(await loader.loadGroups(layout.loadGroups));
          await this.loadMissingSceneModels();
          await this.loadActorMeshModels();
          this.setLoadingStatus("Preparing scene");
          this.convertedUnlitMaterials = convertUnlitModelMaterialsToLit(this.models);
          this.localBounds = computeModelLocalBounds(this.models);
        },
        registerShapeModels: () => {
          const layout = this.layout;
          if (!layout) throw new Error("Runtime level content is not ready to register shape models.");
          registerSceneShapeModels(layout, this.models, this.localBounds);
        },
        applyAssetUvwMappings: () => this.applyAssetUvwMappings(),
        applyMaterialSlots: () => this.loadSceneMaterials(),
        beforeBuildSceneEntities: async () => {},
        buildSceneEntities: () => {
          const layout = this.layout;
          if (!layout) throw new Error("Runtime level content is not ready to build entities.");
          let lightIndex = 0;
          buildSceneEntities(layout, {
            addInstance: (assetId, placements) => {
              if (isMarkerAssetId(assetId)) return;
              this.scene.add(
                tagSceneSource(this.createPersistentInstancedModel(assetId, placements), "static-mesh"),
              );
            },
            addCharacter: (assetId, character) => this.addCharacter(this.models.get(assetId), character),
            addLight: (light) => {
              // Cell-streamed lights render through the pools created below.
              if (!this.streamedLightIndices.has(lightIndex++)) this.addLight(light);
            },
          });
          this.createLightPools();
        },
        buildActorInstances: async () => this.addActorObjects(),
      },
    });
    this.pointerLook = new PointerLookSource(canvas, {
      onInputModeChange: (mode) => {
        const wasGame = this.inputMode === "game";
        this.inputMode = mode;
        // Losing pointer lock during play (Escape / alt-tab) opens the pause menu.
        // This covers browsers that swallow the Escape keydown under pointer lock,
        // where the `menu` action edge would otherwise never fire.
        if (mode === "ui" && wasGame && !this.loadingOverlay?.isVisible) this.uiPresenter()?.openPauseMenu();
      },
    });
    this.pointerButtons = new PointerButtonSource(this.inputActions, canvas);
    this.pointerCursor = new PointerCursorSource(canvas);
    this.interactionPromptElement = this.createInteractionPromptElement();
    this.userSettingsStore = createRuntimeUserSettingsStore();
    this.userSettings = this.userSettingsStore?.read() ?? defaultUserSettings();
    // Seed the active quality profile from the persisted graphics preference so the
    // first scene build resolves post-process at the player's chosen profile (the
    // remaining knobs — shadows, resolution, particle density — are applied once
    // the scene's lights + composer exist; see applyQualitySettings at build end).
    this.qualitySettings = resolveQualitySettings(
      this.userSettings.graphics.selectedQualityLevel,
      this.userSettings.graphics.customSettings,
    );
    if (options.qualityExtensions) this.applyQualityExtensions(options.qualityExtensions);
    // Startup calibration (Faz 4): a fresh player who has never picked a profile
    // gets a hardware-hinted starting profile now, and arms a one-time
    // first-gameplay measurement pass. A manual choice or a prior calibration
    // both suppress this — measurement decides, but the player always wins.
    this.runStartupHintCalibration();
    // The adaptive controller's base ceiling is the resolved profile above; it
    // only ever reduces below it and restores back up to it (plan §17.3).
    this.adaptiveController = new AdaptiveQualityController(this.qualitySettings);
    // Layer 2 attaches here: modules create their subsystems, queue them into a
    // tick slot and publish their services before the shell's own subsystems
    // are queued, so a module's slot — not its start order — fixes its tick.
    // The world the movement solver moves characters through: input, physics,
    // level gravity, the Game Mode's yaw + possession, AI intents and the
    // locomotion sink. All live shell state, so the capability is handed it
    // rather than reaching for it.
    this.runtimeServices.provide(characterMovementHostService, {
      actions: this.inputActions,
      physics: this.physicsSubsystem,
      getGravityY: () => this.gravityY,
      getControlYaw: (entityId) => this.gameModeSession?.controlYawForEntity?.(entityId),
      isPlayerControlled: (entityId) =>
        this.inputMode !== "ui" &&
        this.gameModeSession?.playerState.pawnEntityId === entityId &&
        !this.gameModeSession.playerState.pawnControlSuspended,
      // Resolved per call, so a runtime with no AI capability simply never has
      // an intent for a character and the solver leaves it to input alone.
      getMoveIntent: (entityId, transform, deltaSeconds) =>
        this.runtimeServices
          .resolve(aiCommandsService)
          ?.moveIntentFor(entityId, transform, deltaSeconds),
      reportLocomotion: (entityId, report) => {
        this.locomotionReports.set(entityId, report);
      },
      dynamicBlockers: (entityId) => this.characterBlockerAabbs(entityId),
    });
    // The world the AI capability perceives and plans through. Everything here is
    // shell-owned (the physics-derived nav world, the focus point, the locomotion
    // sink) except the task registry, which is the game's own Layer 3 vocabulary
    // injected through the shell because a capability may not import `@/game`.
    // The VFX capability parents its effect container here once, for the whole
    // runtime's life — hence a host service rather than a level-time fact.
    this.runtimeServices.provide(vfxHostService, {
      scene: this.scene,
      // AssetLoader checks the manifest type before anything reaches GLTFLoader,
      // so a mesh effect can only ever name ids, never a path or arbitrary URL.
      // A model that fails to load drops out of the list rather than failing the
      // whole emitter.
      loadModels: async (modelIds) => {
        if (!this.assetLoader) return [];
        const models = await Promise.all(
          modelIds.map(async (id) => {
            try {
              // Effects hold the model's scene directly; never let a cell free it.
              this.pinModels([id]);
              const scene = (await this.assetLoader!.loadModel(id)).scene;
              await this.applyVfxMeshMaterialSlots(id, scene);
              return scene;
            } catch {
              return null;
            }
          }),
        );
        return models.filter((model): model is Group => model !== null);
      },
    });
    // What the AI-character animation capability needs from the shell: the
    // animation subsystem, the camera distance its LOD samples, the locomotion
    // snapshots the movement layer reports, and the possessed pawn it must skip.
    this.runtimeServices.provide(characterAnimationHostService, {
      addMixer: (mixer, distanceSquared) => this.animationSubsystem.add(mixer, { distanceSquared }),
      distanceSquaredToCamera: (object) => object.position.distanceToSquared(this.camera.position),
      locomotion: (entityId) => this.locomotionReports.get(entityId),
      possessedEntityId: () => this.gameModeSession?.playerState.pawnEntityId ?? null,
    });
    this.runtimeServices.provide(vehicleHostService, {
      debug: this.debug,
      vehicleIds: () => this.physicsSubsystem.vehicleEntityIds(),
      vehicleState: (entityId) => this.physicsSubsystem.vehicleState(entityId),
      vehicleDefinition: (entityId) => this.physicsSubsystem.vehicleDefinition(entityId),
      actorObject: (entityId) => this.actorObjects.get(entityId) ?? null,
      isDriven: (entityId) =>
        this.gameModeSession?.playerState.pawnEntityId === entityId ||
        this.runtimeServices.resolve(vehicleAiService)?.isDriving(entityId) === true,
      possessedEntityId: () => this.gameModeSession?.playerState.pawnEntityId ?? null,
      setVehicleInput: (entityId, input) => this.physicsSubsystem.setVehicleInput(entityId, input),
      surfaceMaterialForWheel: (_entityId, wheel) => this.wheelSurfaceMaterial(wheel),
      surfaceIdForWheel: (_entityId, wheel) => {
        if (!wheel.inContact || wheel.groundEntityId === null || !wheel.contactPoint) return "air";
        const sampler = this.terrainSurfaceSampler(wheel.groundEntityId);
        return (sampler ? sampler.dominantMaterialAt(wheel.contactPoint)
          : this.physicsSubsystem.colliderPhysicalMaterialId(wheel.groundEntityId)) ?? "neutral";
      },
      isSurfaceFxActive: (entityId) => this.physicsSubsystem.isDynamicBodyActive(entityId),
      setGroundSinkProvider: (provider) => this.physicsSubsystem.setVehicleGroundSinkProvider(provider),
      onPhysicsStep: (listener) => this.physicsSubsystem.onFixedStep(listener),
    });
    this.runtimeServices.provide(fractureHostService, {
      physics: {
        setImpactEventThreshold: (entityId, minImpulse) =>
          this.physicsSubsystem.setImpactEventThreshold(entityId, minImpulse, "fracture"),
        impacts: () => this.physicsSubsystem.impacts(),
        addEntities: (entities) => this.physicsSubsystem.addEntities(entities),
        removeEntities: (entityIds) => this.physicsSubsystem.removeEntities(entityIds),
        velocityOf: (entityId) => this.physicsSubsystem.velocityOf(entityId),
        applyImpulse: (entityId, impulse) => this.physicsSubsystem.applyImpulse(entityId, impulse),
        touchesStaticWorld: (position, rotation, points, exclude) =>
          this.physicsSubsystem.touchesStaticWorld(position, rotation, points, exclude),
      },
      model: (assetId) => this.models.get(assetId)?.scene ?? null,
      exteriorMaterial: (assetId) => {
        const materialId = this.resolveAssetMaterialSlots(assetId)?.slots[0];
        return materialId ? this.materialCache.get(materialId) ?? null : null;
      },
      destroySource: (entityId) => {
        // Its scripts see EndPlay (`destroyed`) before the body and object go.
        this.behaviorSubsystem.retireEntity(entityId);
        this.destroyActorEntity(entityId);
      },
      sourcePose: (entityId) => {
        const actor = this.actorObjects.get(entityId);
        if (actor) {
          return {
            position: [actor.position.x, actor.position.y, actor.position.z],
            rotation: [actor.rotation.x, actor.rotation.y, actor.rotation.z].map((radians) => radians * 180 / Math.PI) as [number, number, number],
            scale: [actor.scale.x, actor.scale.y, actor.scale.z],
          };
        }
        const simulated = this.physicsSubsystem.simulatedTransform(entityId);
        return simulated
          ? { position: [...simulated.position], rotation: [...simulated.rotation], scale: [...simulated.scale] }
          : null;
      },
      cellOf: (entityId) => this.partitionCellByEntityId.get(entityId) ?? null,
      isSourceLive: (entityId) => {
        if (this.actorEntityById.has(entityId)) return true;
        const cell = this.partitionCellByEntityId.get(entityId);
        if (!cell) return true;
        if (this.partitionActorIndexById.has(entityId)) return false;
        return this.liveStaticCells.get(cell)?.added.some((entity) => entity.id === entityId) ?? false;
      },
      onCellUnloaded: (listener) => {
        this.cellUnloadedListeners.add(listener);
        return () => this.cellUnloadedListeners.delete(listener);
      },
      attachDynamicObject: (entityId, object) => {
        if (object) this.dynamicRenderObjects.set(entityId, object);
        else this.dynamicRenderObjects.delete(entityId);
      },
      loadMaterial: async (materialId) => (await this.ensureMaterialLoaded(materialId).catch(() => undefined)) ?? null,
      chunkBudget: () => this.qualitySettings.fractureChunkBudget,
    });
    this.runtimeServices.provide(deformableHostService, {
      physics: {
        setImpactEventThreshold: (entityId, minImpulse) =>
          this.physicsSubsystem.setImpactEventThreshold(entityId, minImpulse, "deformable"),
        impacts: () => this.physicsSubsystem.impacts(),
        addEntities: (entities) => this.physicsSubsystem.addEntities(entities),
        removeEntities: (entityIds) => this.physicsSubsystem.removeEntities(entityIds),
        pointVelocity: (entityId, point) => this.physicsSubsystem.pointVelocity(entityId, point),
        angularVelocityOf: (entityId) => this.physicsSubsystem.angularVelocityOf(entityId),
        setBodyVelocity: (entityId, linear, angular) => this.physicsSubsystem.setBodyVelocity(entityId, linear, angular),
        passThroughUntilApart: (entityId, other) => this.physicsSubsystem.passThroughUntilApart(entityId, other),
      },
      attachDynamicObject: (entityId, object) => {
        if (object) this.dynamicRenderObjects.set(entityId, object);
        else this.dynamicRenderObjects.delete(entityId);
      },
      deformableDef: (assetId) => this.deformableDefs.get(assetId) ?? null,
      dentsPerFrame: () => this.qualitySettings.deformableDentsPerFrame,
      wheelNodes: (entityId) =>
        (this.physicsSubsystem.vehicleDefinition(entityId)?.wheels ?? []).flatMap((wheel) => wheel.visualNode ?? []),
      renderObject: (entityId) => {
        const actor = this.actorObjects.get(entityId);
        if (actor) return actor;
        const instance = parseInstanceEntityId(entityId);
        return instance
          ? this.instanceOverrideObjects.get(overrideObjectKey(instance.assetId, instance.placementIndex)) ?? null
          : null;
      },
    });
    this.runtimeServices.provide(terrainSurfaceHostService, {
      deformationAt: (groundEntityId, contactPoint) =>
        this.terrainSurfaceSampler(groundEntityId)?.deformationAt(contactPoint) ?? null,
      hasDeformableTerrain: () => {
        for (const sampler of this.terrainSurfaceSamplers.values()) if (sampler.deformable) return true;
        return false;
      },
      wetTrailSourceAt: (x, y, z) => this.lakes?.wetTrailSourceAt(x, y, z) ?? null,
    });
    this.runtimeServices.provide(aiHostService, {
      debug: this.debug,
      // Resolved when the AI capability starts, so the game module (registered
      // just below, before the capabilities attach) owns the task vocabulary.
      taskRegistry: () => this.runtimeServices.resolve(aiTaskRegistryService),
      navigation: this.physicsSubsystem,
      qualityFocusPosition: () => this.qualityFocusPosition(),
      reportIdleLocomotion: (entityId) => this.reportAiIdleLocomotion(entityId),
    });
    // Layer 3 attaches through the same container: a game module registered by
    // the composition root publishes its game-specific services here, so the
    // shell and the capabilities can resolve them without importing the game.
    // It attaches *before* the capabilities, so a service a Layer 2 module reads
    // while starting (the AI task vocabulary) is already published.
    this.gameModules = createGameModuleHost({
      services: this.runtimeServices,
      scene: this.scene,
      camera: this.camera,
    });
    for (const module of options.gameModules ?? []) this.gameModules.use(module);
    this.capabilities.runtimeStart(this.runtimeServices);
    // The persisted mix is applied here rather than at settings load: the live
    // buses belong to the audio capability, which only exists from this point.
    this.applyUserAudioSettings(this.userSettings);

    // Tick order is declared by slot, not by registration sequence: see
    // RUNTIME_TICK_SLOTS for what each slot means and why the order matters.
    this.runtimeServices.addSubsystem("pre-physics", this.animationSubsystem);
    this.runtimeServices.addSubsystem("pre-physics", this.inputSubsystem);
    this.runtimeServices.addSubsystem("physics", this.physicsSubsystem);
    this.physicsSubsystem.setVehicleSurfaceProvider(createTerrainSurfaceProvider(
      (entityId) => this.terrainSurfaceSampler(entityId),
      createPhysicalMaterialSurfaceProvider((entityId) => this.physicsSubsystem.colliderPhysicalMaterialId(entityId)),
    ));
    this.physicsSubsystem.setTransformSink(this.applyEntityTransformToRender);
    this.behaviorSubsystem = new BehaviorSubsystem(
      this.createSceneBehaviorRegistry(),
      this.inputActions,
      this.syncEntityTransform,
      this.physicsSubsystem,
      this.behaviorAudioBus,
      {
        messageTraceLimit: options.scriptMessageTraceLimit ?? 0,
        onMessageWarnings: (warnings) => {
          for (const warning of warnings) {
            // Animation notifies are fire-and-forget; no subscriber is normal, so
            // don't spam the console when nothing reacts to one.
            if (warning.code === "missing-handler" && warning.envelope?.type === "anim-notify") {
              continue;
            }
            console.warn("[script-message]", warning.message, warning.envelope ?? "");
          }
        },
        // Generic actor command surface (A1/A6): a behavior's setVisibility/
        // setCollisionEnabled/destroy is applied here to the rendered object +
        // physics body.
        actorCommandSink: {
          setVisibility: (entityId, visible) => this.setActorObjectVisible(entityId, visible),
          setCollisionEnabled: (entityId, enabled) =>
            this.physicsSubsystem.setEntityCollisionEnabled(entityId, enabled),
          destroy: (entityId) => this.destroyActorEntity(entityId),
          // Impulse routes to the simulated body; launch to the (kinematic)
          // character subsystem — the two write surfaces Unreal splits as
          // AddImpulse vs LaunchCharacter (A6).
          addImpulse: (entityId, impulse) => this.physicsSubsystem.applyImpulse(entityId, impulse),
          launch: (entityId, velocity, launchOptions) =>
            this.characterMovement()?.launch(entityId, velocity, launchOptions),
          spawn: (request) => {
            this.spawnCoordinator.enqueueRuntimeActor(request);
          },
        },
        // Velocity source for `world.velocityOf` (A6, Unreal GetVelocity): the
        // character subsystem owns the (kinematic) pawn velocity, the physics
        // subsystem the simulated dynamic bodies; character wins when both exist.
        velocityProvider: {
          velocityOf: (entityId) =>
            this.characterMovement()?.velocityOf(entityId) ??
            this.physicsSubsystem.velocityOf(entityId),
        },
      },
    );
    this.runtimeServices.addSubsystem("gameplay", this.behaviorSubsystem);
    // Every subsystem — shell-owned and module-owned — is now known, so install
    // the engine tick in slot order. Nothing may be queued after this point.
    this.runtimeServices.installSubsystems((subsystem) =>
      this.engineApp.registerSubsystem(subsystem),
    );
    // Per-subsystem tick timing (P5.1): `?debug` enables it for the overlay; the
    // adaptive controller also needs it as the bottleneck classifier's passive CPU
    // signal (§7.3), then with a smaller window since it reads seconds-scale trends.
    // Enabling wraps each subsystem update in a clock read; production without
    // either keeps the un-timed loop.
    if (this.debug) {
      this.engineApp.enableProfiling();
      this.declareFrameRegions();
      // Same gate, for the same reason, on the other side of the fence: timer
      // queries cost a driver round trip per frame, so they exist only while
      // somebody is reading the overlay. `create` returns null where the
      // extension is withheld, and the overlay then shows no GPU line at all.
      this.gpuSweepSession.enable();
    } else if (this.userSettings.graphics.adaptiveOptimizationEnabled) {
      this.engineApp.enableProfiling(undefined, ADAPTIVE_PROFILER_WINDOW_FRAMES);
      // Declared here too: the bottleneck classifier reads the same profiler,
      // and without the parent links it would sum a group and its children
      // together and see a CPU share above 1.0.
      this.declareFrameRegions();
    }
    this.keyboardInput.attach();
    this.gamepadInput.attach();
    this.attachTouchControls(canvas);
    this.pointerLook.attach();
    this.pointerButtons.attach();
    this.pointerCursor.attach();

    this.travelCoordinator = new RuntimeTravelCoordinator({
      clearPendingRestore: () => this.saveGameCommands()?.clearPendingRestore(),
      beginLoadingUi: (status) => this.beginLoadingUi(status),
      finishLoadingUi: () => this.finishLoadingUi(),
      showLoadError: (message) =>
        this.loadingOverlay?.showError(message, () => {
          if (typeof location !== "undefined") location.reload();
        }),
      teardownScene: () => this.teardownScene(),
      buildScene: (layoutPath, spawnTag) => this.buildScene(layoutPath, spawnTag),
    });

    this.spawnCoordinator = new RuntimeActorSpawnCoordinator({
      hasLayout: () => this.layout !== null,
      hasActorEntity: (entityId) => this.actorEntityById.has(entityId),
      loadActorClass: (classRef) => this.loadActorClass(classRef),
      registerActorEntity: (entity) => this.registerActorEntity(entity),
      loadActorMeshModels: (entities) => this.loadActorMeshModels(entities),
      addActorObject: (entity) => this.addActorObject(entity),
      addEntityToPhysics: (entity) => this.physicsSubsystem.addEntity(entity),
      addEntityToBehavior: (entity, owner) =>
        this.behaviorSubsystem.addEntity(entity, { owner }),
      addEntityToModules: (entity) => this.runtimeServices.addEntity(entity),
      playAutoPlayAudio: (entity) => this.audioCommands()?.playEntityAudio(entity),
      playAutoPlayParticle: (entity) => {
        void this.vfxCommands()?.playAutoPlayEntity(entity);
      },
    }, options.spawnBudgetPerFrame !== undefined ? { maxSpawnsPerFrame: options.spawnBudgetPerFrame } : {});

    this.setupLoadingOverlay();
    if (options.autoLoadLevel ?? true) void this.loadActiveProjectScene();
    this.handleResize();
    window.addEventListener("resize", this.handleResize);
    window.addEventListener("storage", this.handleUserSettingsStorage);
  }

  /**
   * Builds this level's behavior registry from the game module's factory. Which
   * behavior scripts exist is game content (Layer 3); what they may call back
   * into is this shell, so the host sinks below are the whole contract. With no
   * game module registered the level still builds — authored `behavior`
   * components simply resolve to nothing.
   */
  private createSceneBehaviorRegistry(): BehaviorRegistry {
    const createRegistry = this.runtimeServices.resolve(behaviorRegistryFactoryService);
    if (!createRegistry) return EMPTY_BEHAVIOR_REGISTRY;
    return createRegistry({
      getGravityY: () => this.gravityY,
      reportLocomotion: (entityId, report) => {
        this.locomotionReports.set(entityId, report);
      },
      onGoalReached: (entityId) => {
        console.info("[runtime] goal reached", entityId);
      },
      onInteraction: (entityId, action) => {
        console.info("[runtime] interaction", action, entityId);
      },
      onInteractionOverlap: (entityId, action, prompt, overlapping) => {
        this.setInteractionPrompt(entityId, action, prompt, overlapping);
      },
      onActorLightToggle: (entityId, enabled) => {
        this.setActorLightEnabled(entityId, enabled);
      },
      onActorParticleEffect: (entityId) => {
        const entity = this.actorEntityById.get(entityId);
        if (entity) void this.vfxCommands()?.triggerEntityEffect(entity);
      },
      onLevelTravel: (_entityId, targetLevel, targetSpawn) => {
        this.travelCoordinator.requestLevelTravel(targetLevel, targetSpawn);
      },
      onCheckpoint: (_entityId, slot) => {
        // No save capability registered: a checkpoint volume is still a valid
        // trigger volume, it just has nothing to write to.
        this.saveGameCommands()?.writeCheckpointSave(slot);
      },
      // The active Game Mode owns possession: only the pawn it possessed
      // (none, under the default camera mode) is driven by player input.
      isPlayerControlled: (entityId) =>
        this.inputMode !== "ui" &&
        this.gameModeSession?.playerState.pawnEntityId === entityId &&
        !this.gameModeSession.playerState.pawnControlSuspended,
    });
  }

  /**
   * Mounts the boot/travel loading overlay (P4) and subscribes it to the model
   * load tracker: every settle updates the bar + detail line and mirrors the same
   * values into the UI ViewModel (`loading.*`) for any fork HUD binding them.
   * Shown immediately so boot never flashes a black canvas.
   */
  private setupLoadingOverlay(): void {
    const host = typeof document !== "undefined" ? document.getElementById("ui-overlay") : null;
    if (!host) return;
    this.loadingOverlay = new LoadingOverlay(host);
    this.loadProgress.subscribe((snapshot) => {
      const detail = formatLoadDetail(snapshot);
      this.loadingOverlay?.setProgress(snapshot.fraction, detail);
      this.uiStore.setField("loading.percent", Math.round(snapshot.fraction * 100));
      this.uiStore.setField("loading.detail", detail);
    });
    // Shown/hidden by beginLoadingUi / finishLoadingUi around each boot + travel.
  }

  /** Sets the loading overlay's phase status line + the `loading.status` field. */
  private setLoadingStatus(status: string): void {
    this.loadingOverlay?.setStatus(status);
    this.uiStore.setField("loading.status", status);
  }

  /**
   * Registers a Layer 3 game module. Called by `createForgeRuntime().use()`
   * before the first level is loaded, so the module's `register` hook can
   * publish services the level build resolves. Registering after a level is
   * already built is allowed, but that level's `onLevelLoaded` has passed —
   * the module first sees the next one.
   */
  useGameModule(module: ForgeGameModule): void {
    this.gameModules.use(module);
  }

  /**
   * Loads the active project (once) and builds a level: the given public-root
   * relative path, or the project's default scene when none is given. This is
   * the explicit entry point `createForgeRuntime` drives; a shell constructed
   * with `autoLoadLevel` still calls the same path from its constructor.
   */
  async loadLevel(levelPath?: string): Promise<void> {
    await this.loadActiveProjectScene(levelPath);
  }

  start(): void {
    this.lastTime = performance.now();
    this.gameModules.start();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
    const loop = (now: number) => {
      this.frameHandle = requestAnimationFrame(loop);
      const rawDeltaMs = now - this.lastTime;
      // Frame-time stats see the RAW delta so >100 ms hitches stay visible; the
      // simulation runs on a clamped delta for stability (plan §3.1), and since
      // F4 on a scaled one — see the three-delta note just below.
      if (this.skipFrameMetricSample) this.skipFrameMetricSample = false;
      else this.frameMetrics.record(rawDeltaMs);
      const deltaMs = Math.min(rawDeltaMs, 100);
      this.lastTime = now;
      // The single point time control is applied (F4). Three deltas leave here
      // and they are deliberately different numbers:
      //   rawDeltaMs      — what the display did. Frame metrics read this and
      //                     only this, above: a stall is a stall whatever the
      //                     simulation was told, and scaling it would report
      //                     four times fewer dropped frames at 4x.
      //   deltaMs         — real elapsed time, clamped. Anything measuring the
      //                     session rather than simulating it (the adaptive
      //                     controller, the startup calibration) uses it, and
      //                     so does look/input, so a paused scene can still be
      //                     looked around — which is most of what a diagnostic
      //                     pause is for.
      //   simulationMs    — scaled, and exactly 0 while anything holds a pause.
      //                     The world's own clock.
      const requestedMs = this.timeControl.simulationDelta(deltaMs);
      // IO keeps advancing on real frames while an unloaded pawn footprint holds
      // the whole simulation at its current pose (including rigid-body pawns).
      const terrainHeld = this.updateTerrainStreaming(requestedMs / 1000);
      this.updateWorldPartition();
      if (!this.modelEvictionPaused) this.modelResidency.update();
      this.updateTerrainHoldOverlay(terrainHeld, now);
      const simulationMs = terrainHeld ? 0 : requestedMs;
      this.simulationClockMs += simulationMs;
      // Frame regions (F1). Every span below is bracketed by `perfMark` /
      // `perfRegion`, which cost one property read each while profiling is off.
      // The frame itself is timed around all of it as the denominator, and it
      // opens here — before the gamepad poll — so that nothing the loop does
      // falls outside the number the regions are shares of. The difference
      // between it and them is the `unmeasured` row, and that row is the
      // reason the account can be trusted at all.
      const frameMark = this.perfMark();
      beginSceneRuntimeFrameStats(this.renderer);
      // Gamepad is poll-only: feed it before the input subsystem advances.
      this.gamepadInput.poll();
      // Look/aim on real time (see above); everything that moves the world on
      // simulation time.
      this.gameModeSession?.beforeEngineUpdate?.(deltaMs / 1000);
      if (!terrainHeld) this.engineApp.update(simulationMs / 1000);
      let mark = this.perfMark();
      this.spawnCoordinator.advance();
      this.perfRegion(FRAME_REGION_SPAWN, mark);
      mark = this.perfMark();
      this.tickStartupCalibration(deltaMs / 1000);
      this.tickAdaptiveQuality(deltaMs / 1000);
      this.applyKillZ();
      this.perfRegion(FRAME_REGION_QUALITY, mark);
      // Layer 2 ticks after the engine spine and before the Game Mode (Layer 3),
      // so game rules read capability state produced this frame.
      mark = this.perfMark();
      this.capabilities.update(simulationMs / 1000);
      this.perfRegion(FRAME_REGION_CAPABILITIES, mark);
      // (The `menu` edge is consumed by the UI capability inside
      // `capabilities.update` above — after input advances, before the Game Mode
      // reads it — so opening a screen suppresses this frame's camera/movement.)
      mark = this.perfMark();
      this.gameModeSession?.update(simulationMs / 1000);
      this.perfRegion(FRAME_REGION_GAME_MODE, mark);
      // Layer 3 ticks last: a game module reacts to the world the engine spine,
      // the capabilities and the Game Mode have already resolved this frame, and
      // the UI-store flush right below carries whatever it wrote into the HUD.
      mark = this.perfMark();
      this.gameModules.update(simulationMs / 1000);
      this.perfRegion(FRAME_REGION_GAME_MODULES, mark);
      mark = this.perfMark();
      this.updateUiStore();
      this.uiPresenter()?.projectWorldWidgets();
      this.perfRegion(FRAME_REGION_UI, mark);
      mark = this.perfMark();
      this.updateAudioListener();
      this.perfRegion(FRAME_REGION_AUDIO_LISTENER, mark);
      mark = this.perfMark();
      this.updateColliderDebugWires();
      this.perfRegion(FRAME_REGION_DEBUG_WIRES, mark);
      mark = this.perfMark();
      this.environment.update(simulationMs / 1000);
      this.updateWorldEnvironment();
      this.perfRegion(FRAME_REGION_ENVIRONMENT, mark);
      mark = this.perfMark();
      this.foliageCellStreaming?.update([this.camera.position.x, this.camera.position.z]);
      this.proceduralFoliageRing?.update(
        [this.camera.position.x, this.camera.position.z],
        this.qualitySettings.foliageCullDistanceScale,
        this.qualitySettings.grassDensity,
      );
      this.foliageBinding?.updateCulling(
        this.camera.position,
        this.qualitySettings.foliageCullDistanceScale,
      );
      this.updateWindSway();
      this.perfRegion(FRAME_REGION_FOLIAGE, mark);
      // Shadow frusta first: the terrain keeps the nodes its own shadow casts from.
      this.updateFollowShadow();
      mark = this.perfMark();
      const shadowLights = this.terrainShadowLights();
      this.oceans?.update(simulationMs / 1000, this.camera);
      this.puddles?.update();
      this.puddles?.updateWind(resolveLevelWind(this.layout, this.worldEnvironmentState()), this.simulationClockMs / 1000);
      for (const object of this.landscapeObjects) updateLandscapeLod(object, this.camera, shadowLights);
      this.perfRegion(FRAME_REGION_TERRAIN, mark);
      mark = this.perfMark();
      // An absolute clock rather than a delta, so it gets a clock that has been
      // advancing by the scaled delta — otherwise a scrolling material would
      // keep sliding across a paused scene.
      advanceForgeMaterialAnimations(this.simulationClockMs / 1000);
      this.perfRegion(FRAME_REGION_MATERIALS, mark);
      // The span covers only the draw submission — post-process included, since a
      // pipeline's passes are exactly what a GPU-bound frame is usually spending
      // its time on. Results land a few frames later; `poll` collects them.
      mark = this.perfMark();
      // The sweep decides what this frame draws, and tags the GPU query with the
      // step it belongs to. Tag 0 stays reserved for ordinary frames, so the
      // rolling `gpu` readout is never fed a deliberately crippled frame.
      this.gpuSweepSession.beginFrame();
      this.staticDetailCulling?.update(this.camera.position, this.qualitySettings.foliageCullDistanceScale);
      this.hlodProxies?.update(this.camera.position.x, this.camera.position.z, this.camera.far, (key) => this.liveStaticCells.has(key));
      // Simulation time, not real time: the frame is still drawn while the world
      // is held (the GPU sweep depends on exactly that), but an animated pass must
      // not keep advancing over a scene that has stopped.
      if (this.postProcessPipeline && !this.gpuSweepSession.bypassPostProcess && this.postProcessPipeline.requiresRendering()) {
        this.postProcessPipeline.render(simulationMs / 1000);
      }
      else this.renderer.render(this.scene, this.camera);
      this.gpuSweepSession.endFrame();
      // CPU only — what it cost to *issue* the frame, not to draw it. The GPU
      // side of the same span is the `gpu` line, and the two are read together
      // precisely because they are not the same number.
      this.perfRegion(FRAME_REGION_RENDER, mark);
      // The frame is closed before the overlay callback: the readout is a
      // consumer of the frame it reports, never part of it.
      mark = this.perfMark();
      this.publishPerfWitness(deltaMs);
      this.perfRegion(FRAME_REGION_WITNESS, mark);
      this.engineApp.recordFrame(this.perfElapsed(frameMark));
      // An armed capture is the frame's last act, after its own total is in.
      // Whatever the consumer then draws (a modal, several hundred DOM nodes)
      // lands outside the frame it is describing, which is the only way the
      // numbers in it stay true.
      const armed = this.armedFrameCapture;
      if (armed) {
        this.armedFrameCapture = null;
        const captured = this.engineApp.captureProfileFrame();
        if (captured) {
          armed(captured, {
            sceneSeconds: this.engineApp.sceneSeconds,
            timeScale: this.timeControl.timeScale,
            paused: this.timeControl.paused,
          });
        }
      }
      this.engineApp.endProfileFrame();
      this.onFrame?.(deltaMs);
    };
    this.frameHandle = requestAnimationFrame(loop);
  }

  dispose(): void {
    cancelAnimationFrame(this.frameHandle);
    // Reverse layering on teardown: Layer 3 first, then Layer 2, so a game
    // module can still resolve the capability services it was built against.
    this.gameModules.dispose();
    this.capabilities.dispose();
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("storage", this.handleUserSettingsStorage);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    this.loadingOverlay?.dispose();
    this.loadingOverlay = null;
    this.keyboardInput.detach();
    this.gamepadInput.detach();
    this.touchInput?.detach();
    this.touchInput = null;
    this.pointerLook.detach();
    this.pointerButtons.detach();
    this.pointerCursor.detach();
    // The VFX subsystem is registered, so engineApp.dispose() (below) tears down
    // its effects + caches through the subsystem registry, like the audio one.
    this.gameModeSession?.dispose();
    this.gpuSweepSession.dispose();
    this.postProcessPipeline?.dispose();
    this.postProcessPipeline = null;
    this.environment.teardown();
    for (const bake of this.reflectionCaptureBakes) {
      if (bake) disposeSphereReflectionCaptureBake(bake);
    }
    this.reflectionCaptureBakes = [];
    for (const reflector of this.reflectionPlaneObjects) {
      this.scene.remove(reflector);
      disposeReflectionPlaneObject(reflector);
    }
    this.reflectionPlaneObjects = [];
    for (const surface of this.reflectiveSurfaceObjects) {
      this.scene.remove(surface);
      disposeReflectiveSurfaceObject(surface);
    }
    this.reflectiveSurfaceObjects = [];
    for (const volume of this.blockingVolumeObjects) {
      this.scene.remove(volume);
      disposeBlockingVolumeObject(volume);
    }
    this.blockingVolumeObjects = [];
    for (const spline of this.splineDebugObjects) {
      this.scene.remove(spline);
      disposeSplineObject(spline);
    }
    this.splineDebugObjects = [];
    for (const group of this.splineGeneratedGroups) disposeSplineGeneratedGroup(group);
    this.splineGeneratedGroups = [];
    this.splineColliderEntities = [];
    for (const object of this.landscapeObjects) {
      this.scene.remove(object);
      disposeLandscapeObject(object);
    }
    this.landscapeObjects = [];
    this.riverWaterBuild += 1;
    this.riverFoamAborter.abort(); this.riverFoam.clear();
    this.lakes?.dispose();
    this.oceans?.dispose(); this.oceans = null;
    this.puddles?.dispose();
    this.terrainSurfaceSamplers.clear();
    for (const object of this.riverWaterObjects) {
      this.scene.remove(object);
      disposeRiverWaterObject(object);
    }
    this.riverWaterObjects = [];
    for (const texture of this.landscapeLayerTextures) texture.dispose();
    this.landscapeLayerTextures = [];
    for (const texture of this.riverWaterTextures.values()) texture.dispose();
    this.riverWaterTextures.clear();
    this.landscapeColliderEntities = [];
    this.landscapeColliderObjects.clear();
    this.disposeInstanceProbeMaterials();
    this.interactionPromptElement.remove();
    void this.engineApp.dispose();
    this.sceneShell.dispose();
  }

  getRenderStats(): { drawCalls: number; triangles: number } {
    return readSceneRuntimeStats(this.renderer);
  }

  /**
   * Declares the shape of this shell's frame to the profiler.
   *
   * Every region here is top-level: they are the phases of the loop, siblings
   * of the `engine` block rather than children of it. The one nested group in
   * the runtime today is `engine` itself, whose children are the subsystems —
   * and a capability module's subsystem lands there too, because it ticks in
   * the registry, not inside `capabilities.update()`.
   */
  private declareFrameRegions(): void {
    for (const id of [
      FRAME_REGION_SPAWN,
      FRAME_REGION_QUALITY,
      FRAME_REGION_CAPABILITIES,
      FRAME_REGION_GAME_MODE,
      FRAME_REGION_GAME_MODULES,
      FRAME_REGION_UI,
      FRAME_REGION_AUDIO_LISTENER,
      FRAME_REGION_ENVIRONMENT,
      FRAME_REGION_FOLIAGE,
      FRAME_REGION_TERRAIN,
      FRAME_REGION_MATERIALS,
      FRAME_REGION_RENDER,
    ]) {
      this.engineApp.declareRegion({ id });
    }
    // Marked, not hidden: the collider wires are drawn for the diagnostic route
    // only, so a reader comparing this frame with a shipped one can see which
    // milliseconds the shipped build never pays.
    this.engineApp.declareRegion({ id: FRAME_REGION_DEBUG_WIRES, debugOnly: true });
    this.engineApp.declareRegion({ id: FRAME_REGION_WITNESS, debugOnly: true });
  }

  /**
   * Opens a timing span, or returns 0 when nothing is profiling.
   *
   * One property read in the off case — no clock, no closure, no allocation —
   * which is what lets the loop above stay instrumented unconditionally
   * instead of growing a second debug-only copy of itself.
   */
  private perfMark(): number {
    return this.engineApp.profiling ? performance.now() : 0;
  }

  /** Closes a span opened by {@link perfMark} and files it under `id`. */
  private perfRegion(id: string, mark: number): void {
    if (mark !== 0) this.engineApp.recordRegion(id, performance.now() - mark);
  }

  /**
   * Adds fork-owned fields to the perf witness — a match clock, a population
   * count, whatever a fork correlates its frame times against.
   *
   * Here rather than in the engine because the template has no such concepts,
   * and a witness whose shared field names mean something different per fork
   * is a witness nothing can compare.
   */
  setPerfWitnessExtra(
    read: (() => Record<string, number | string | boolean | null>) | null,
  ): void {
    this.perfWitnessExtra = read;
  }

  /**
   * Writes the machine-readable witness onto the canvas, on its own cadence.
   *
   * `?debug` only, and marked as diagnostic-only cost: a shipped game has no
   * reader for it and should not pay for the serialisation. Reads real time,
   * not simulation time, so the sampling interval does not stretch at 0.5x or
   * stop dead while the scene is held.
   */
  private publishPerfWitness(realDeltaMs: number): void {
    if (!this.debug) return;
    this.perfWitnessDueInMs -= realDeltaMs;
    if (this.perfWitnessDueInMs > 0) return;
    this.perfWitnessDueInMs = PERF_WITNESS_INTERVAL_MS;
    const { drawCalls, triangles } = this.getRenderStats();
    const memory = this.getPerfMemorySnapshot();
    const adaptive = this.getAdaptiveDebugSnapshot();
    this.renderer.domElement.dataset.forgePerf = serializePerfWitness(
      buildPerfWitness({
        metrics: this.frameMetrics.metrics(),
        spikes: this.frameMetrics.spikeCounts(),
        gpu: this.getGpuFrameStats(),
        drawCalls,
        triangles,
        geometries: memory.render.geometries,
        textures: memory.render.textures,
        programs: memory.render.programs,
        jsHeapBytes: memory.jsHeapBytes,
        qualityLevel: adaptive.qualityLevel,
        adaptiveEnabled: adaptive.adaptiveEnabled,
        reductionDepth: adaptive.reductionDepth,
        timeScale: this.timeControl.timeScale,
        paused: this.timeControl.paused,
        sceneSeconds: this.engineApp.sceneSeconds,
        ...(this.perfWitnessExtra ? { extra: this.perfWitnessExtra() } : {}),
      }),
    );
  }

  /** Elapsed milliseconds since a {@link perfMark}, or 0 when it never opened. */
  private perfElapsed(mark: number): number {
    return mark === 0 ? 0 : performance.now() - mark;
  }

  /**
   * Starts the GPU A/B sweep: turns each content category off in turn, with an
   * untouched frame measured either side of every step, and reports what each
   * one gives back.
   *
   * Holds the world still for the duration under its own pause holder, because
   * an A/B across several seconds only means anything if the two sides are the
   * same scene. Rendering carries on — that is the whole measurement. The hold
   * is released at the end, and only that hold: a pause the game was already
   * holding is left exactly as it was found.
   *
   * Reports `failed` rather than an empty table when there is no GPU timer:
   * a table of zeros would read as `nothing costs anything`, which is a wrong
   * answer wearing the clothes of a right one.
   */
  startGpuSweep(consume: (outcome: GpuSweepOutcome) => void): void {
    this.gpuSweepSession.start(consume);
  }

  /**
   * Pause holders and the simulation speed multiplier.
   *
   * Public because a pause has more than one legitimate owner — a menu, a
   * cutscene, the diagnostic panel — and each releases only its own hold.
   */
  getTimeControl(): TimeControl {
    return this.timeControl;
  }

  /**
   * Arms a one-frame CPU capture; the consumer is called once, at the end of
   * the next frame.
   *
   * Armed rather than taken on the spot, because a capture requested from a
   * button click would describe a frame that was already half over, with the
   * click handler's own work inside it. Never fires while nothing is
   * profiling — there would be nothing to report.
   */
  armFrameCapture(consume: FrameCaptureConsumer): void {
    if (!this.engineApp.profiling) return;
    this.armedFrameCapture = consume;
  }

  /** Windowed frame-time stats (avg / P95 / spikes) over the 5 s decision window. */
  getFrameMetricsSnapshot(): FrameMetrics {
    return this.frameMetrics.metrics();
  }

  /**
   * Windowed GPU frame time, or `null` when nothing is measuring it — no `?debug`,
   * or a browser without `EXT_disjoint_timer_query_webgl2`. Never a zero, because
   * "the GPU cost nothing" and "nobody measured the GPU" must not read alike.
   */
  getGpuFrameStats(): GpuFrameStats | null {
    return this.gpuSweepSession.frameStats();
  }

  /** Stall tallies over the same window the `frame` line averages. */
  getFrameSpikeCounts(): FrameSpikeCounts {
    return this.frameMetrics.spikeCounts();
  }

  /**
   * The drawing buffer being shaded: CSS size and the effective pixel ratio the
   * quality profile settled on (not `window.devicePixelRatio`, which is what the
   * display offers rather than what is being rendered).
   */
  getDrawingBufferSnapshot(): DrawingBufferSnapshot {
    const size = this.renderer.getSize(new Vector2());
    return { width: size.x, height: size.y, pixelRatio: this.renderer.getPixelRatio() };
  }

  /**
   * Walks the visible scene once for the graph and shadow-caster readouts.
   *
   * Called by the overlay on its half-second cadence, never from the frame loop.
   */
  getSceneCostSnapshot(): SceneCostSnapshot {
    return buildSceneCostSnapshot(this.scene as unknown as SceneCostObject);
  }

  /**
   * The shared voice budget, or `null` when no audio capability is registered —
   * a silent runtime and an unmeasured one must not read alike.
   */
  getAudioBudgetSnapshot(): AudioBudgetReadout | null {
    return this.audioCommands()?.voiceStats() ?? null;
  }

  /** The active runtime quality profile (defaults to Ultra). */
  getQualitySettings(): QualitySettings {
    return this.qualitySettings;
  }

  /**
   * Applies the optional Phase 7 content-quality hooks supplied by a game fork.
   * These values are runtime-only and intentionally separate from the template
   * profiles: Forge has no universal NPC population, world scale or LOD policy.
   */
  applyQualityExtensions(extensions: QualityExtensions): void {
    this.qualityExtensions = { ...extensions };
    this.runtimeServices.resolve(aiCommandsService)?.setDistanceUpdateSettings(
      extensions.aiUpdateHz !== undefined ? { farUpdateHz: extensions.aiUpdateHz } : {},
    );
    this.animationSubsystem.setDistanceUpdateSettings(
      extensions.farAnimationUpdateHz !== undefined ? { farUpdateHz: extensions.farAnimationUpdateHz } : {},
    );
    this.physicsSubsystem.setDynamicActiveArea(
      extensions.physicsActiveDistance !== undefined
        ? {
            activeDistance: extensions.physicsActiveDistance,
            focusPosition: () => this.qualityFocusPosition(),
          }
        : {},
    );
    applyLodBias(this.scene, extensions.lodBias);
    this.applyViewDistance();
  }

  /**
   * Pins every gameplay camera's far plane to the level's view distance × the
   * fork's `viewDistanceMultiplier` (OPEN_WORLD_PLAN Faz 7a). A level without
   * `worldSettings.viewDistance` keeps each camera's own far clip.
   */
  private applyViewDistance(): void {
    const far = effectiveViewDistance(this.authoredViewDistance ?? undefined, this.qualityExtensions.viewDistanceMultiplier);
    const farViewMode = isFarViewMode(far);
    const depthMode = setSceneDepthMode(this.renderer, farViewMode ? "reversed" : "standard", {
      scene: this.scene,
      cameras: [this.camera],
    });
    const nearMin = farViewMode && depthMode === "standard" ? FAR_VIEW_FALLBACK_NEAR : 0;
    if (nearMin > 0 && !this.warnedNoReversedDepth) {
      this.warnedNoReversedDepth = true;
      console.warn(
        `[view-distance] EXT_clip_control is unavailable: far view mode raises the near plane to ${FAR_VIEW_FALLBACK_NEAR} m instead of reversed-Z`,
      );
    }
    setCameraFarOverride(this.camera, far, { nearMin });
    if (farViewMode && far !== null && this.layout) {
      const fog = this.layout.heightFog ? resolveHeightFog(this.layout.heightFog) : null;
      const opacity = heightFogOpacityAt(fog, far, this.camera.position.y);
      if (opacity < VIEW_DISTANCE_FOG_WARN_OPACITY) {
        console.warn(
          `[view-distance] fog is ${Math.round(opacity * 100)}% opaque at the ${Math.round(far)} m far plane, so terrain ends in a hard edge; use Height Fog > Fit to View Distance`,
        );
      }
    }
    if (farViewMode !== this.farViewMode) {
      this.farViewMode = farViewMode;
      // Far view mode always renders through the float-depth composer target.
      if (this.layout) this.applyRuntimePostProcess();
    }
  }

  getQualityExtensions(): Readonly<QualityExtensions> {
    return this.qualityExtensions;
  }

  /**
   * Central quality applier (Faz 2). Sets the active profile and re-resolves the
   * runtime accordingly, without ever writing layout/authored data (Principle
   * #2). Drives render scale + pixel-ratio cap, shadows (toggle / map size /
   * coverage), the post-process chain (GTAO / DoF / bloom / SMAA gate off through
   * {@link applyQualityToPostProcess}) and particle density; foliage cull is read
   * live in the frame loop from {@link QualitySettings.foliageCullDistanceScale}.
   * Runtime-only: the editor SceneApp never calls this, so the editor viewport is
   * unaffected.
   *
   * Resolution is applied before the post-process rebuild so a freshly created
   * composer inherits the scaled pixel ratio from the renderer at construction.
   */
  applyQualitySettings(settings: QualitySettings): void {
    this.qualitySettings = settings;
    this.applyRuntimeResolution();
    this.applyRuntimeShadowQuality();
    this.vfxCommands()?.setGlobalDensity(settings.particleDensity);
    setTerrainTrackDetailLevels(settings.terrainTrackDetailLevels);
    setTerrainSelfShadow(settings.terrainSelfShadow);
    setTerrainFarTiling(settings.terrainFarTiling);
    setTerrainWaterQuality(settings.terrainWaterQuality);
    void this.lakes?.setQuality(lakeQuality(settings)).catch(error => console.warn("[lake-quality]", error));
    this.oceans?.setReflectionQuality(lakeQuality(settings).reflectionQuality);
    this.oceans?.setCausticsAllowed(lakeQuality(settings).causticsAllowed);
    this.puddleReflections.setQuality(lakeQuality(settings).reflectionQuality);
    if (!settings.lakeFoamAllowed) this.riverFoam.clearLoaded();
    for(const river of this.riverWaterObjects) {
      void river.applyQuality(lakeQuality(settings));
    }
    this.applyRuntimePostProcess();
  }

  /**
   * Applies a new player-chosen or calibrated **base profile** (Faz 6): resets the
   * adaptive controller's ceiling to this profile — dropping any transient runtime
   * reductions — then drives the renderer. Distinct from {@link applyQualitySettings},
   * which the adaptive controller uses to push its own reduced settings *without*
   * moving the base.
   */
  private applyQualityProfile(base: QualitySettings): void {
    this.adaptiveController?.setBase(base);
    this.applyQualitySettings(base);
  }

  /**
   * Applies the active profile's render scale + pixel-ratio cap by folding both
   * into the renderer's pixel ratio (drawing-buffer scale; CSS size unchanged),
   * then syncs the post-process composer's cached ratio so its targets match.
   */
  private applyRuntimeResolution(): void {
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio : 1;
    const ratio = effectiveDevicePixelRatio(dpr, this.qualitySettings);
    this.renderer.setPixelRatio(ratio);
    this.postProcessPipeline?.setPixelRatio(ratio);
  }

  /** Per-subsystem tick timing for the `?debug` overlay, or null when profiling is off. */
  getSubsystemProfileSnapshot(): SubsystemProfileSnapshot | null {
    return this.engineApp.getProfileSnapshot();
  }

  /**
   * Classifies the current bottleneck (Faz 5) from live passive signals — frame
   * metrics, the CPU subsystem profile (when profiling is on) and the perf budget
   * — for the `?debug` overlay and, later, the adaptive controller (Faz 6). Pure
   * reasoning lives in {@link classifyBottleneck}; this only gathers the inputs.
   * Returns null until the frame-time window has samples. The rare render-scale
   * probe and the load-activity correlation are Faz 6 inputs, so they are omitted
   * here (the classifier stays on passive signals).
   */
  getBottleneckSnapshot(): BottleneckResult | null {
    const metrics = this.frameMetrics.metrics();
    if (metrics.sampleCount === 0) return null;
    const { drawCalls, triangles } = this.getRenderStats();
    const memory = readSceneRuntimeMemory(this.renderer);
    return classifyBottleneck({
      metrics,
      subsystems: this.engineApp.getProfileSnapshot(),
      budget: evaluatePerfBudget({ drawCalls, triangles, textures: memory.textures }),
      targetFrameTimeMs: this.userSettings.graphics.targetFrameRate === 30 ? 33.3 : 16.7,
    });
  }

  /**
   * Live VFX runtime counts for the `?debug` overlay (active/alive/pool/cache).
   * All zero when no VFX capability is registered — there is nothing to count.
   */
  getVfxDebugSnapshot(): VfxDebugSnapshot {
    return (
      this.vfxCommands()?.debugSnapshot() ?? {
        activeInstances: 0,
        aliveParticles: 0,
        pooledInstances: 0,
        cachedDefinitions: 0,
        instances: [],
      }
    );
  }

  /**
   * GPU resource counts (always) plus the JS heap when the browser exposes
   * `performance.memory` (Chrome-only, guarded) for the `?debug` memory readout.
   */
  getPerfMemorySnapshot(): PerfMemorySnapshot {
    return buildPerfMemorySnapshot(readSceneRuntimeMemory(this.renderer));
  }

  getScriptMessageDebugSnapshot(): ScriptMessageDebugSnapshot {
    return this.behaviorSubsystem.getScriptMessageDebugSnapshot();
  }

  /**
   * Snapshots the AI subsystem (active controllers + blackboards) for `?debug`.
   * Reports a disabled, controller-less AI when no AI capability is registered.
   */
  getAiDebugSnapshot(): AiDebugSnapshot {
    return (
      this.runtimeServices.resolve(aiDebugService)?.controllers() ?? {
        enabled: false,
        controllerCount: 0,
        controllers: [],
      }
    );
  }

  /** Public runtime spline facade for game systems; never exposes mutable layout data. */
  getSplineById(id: string | null | undefined): SplineQuery | null {
    return this.splineRegistry.getSplineById(id);
  }

  getSplinesByTag(tag: string | null | undefined): readonly SplineQuery[] {
    return this.splineRegistry.getSplinesByTag(tag);
  }

  /**
   * Snapshots Generic Spline-driven entities for `?debug` and browser smoke
   * checks. Empty when the spline-follower module is not part of this runtime's
   * capability set — there is nothing following a spline to report.
   */
  getSplinePathFollowerDebugSnapshot(): readonly SplinePathFollowerDebugState[] {
    return this.runtimeServices.resolve(splineFollowerDebugService)?.followers() ?? [];
  }

  /**
   * Snapshots the vehicle AI drivers for `?debug` and browser smoke checks.
   * Empty when the vehicle-ai module is not part of this runtime.
   */
  getVehicleAiDebugSnapshot(): readonly VehicleAiDriverDebugState[] {
    return this.runtimeServices.resolve(vehicleAiService)?.drivers() ?? [];
  }

  /**
   * Snapshots AI path following (waypoints, stuck recovery) for `?debug`. Empty
   * when no AI capability is registered: nothing is planning a path, so there is
   * no nav world to describe either.
   */
  getAiNavigationDebugSnapshot(): AiNavigationDebugSnapshot {
    return (
      this.runtimeServices.resolve(aiDebugService)?.navigation() ?? {
        blockers: [],
        agentClearances: [],
        bounds: [],
        followers: [],
      }
    );
  }

  /**
   * Settles an agent into idle the frame its move ends at the goal, instead of
   * leaving the last walking report standing. Handed to the AI capability as
   * part of its host: the locomotion reports are the shell's.
   */
  private reportAiIdleLocomotion(entityId: string): void {
    const previous = this.locomotionReports.get(entityId);
    this.locomotionReports.set(entityId, {
      planarSpeed: 0,
      grounded: previous?.grounded ?? true,
      velocityY: 0,
    });
  }

  private characterBlockerAabbs(excludeEntityId: string): Aabb3[] {
    const blockers: Aabb3[] = [];
    this.characterMovement()?.forEachCharacter((entityId, transform) => {
      if (entityId === excludeEntityId) return;
      // A switched-off character (a driver riding inside a vehicle) blocks nobody.
      if (!this.physicsSubsystem.isEntityCollisionEnabled(entityId)) return;
      const half = this.physicsSubsystem.colliderHalfExtents(entityId);
      if (!half) return;
      blockers.push({
        min: [
          transform.position[0] - half[0],
          transform.position[1],
          transform.position[2] - half[2],
        ],
        max: [
          transform.position[0] + half[0],
          transform.position[1] + half[1] * 2,
          transform.position[2] + half[2],
        ],
      });
    });
    return blockers;
  }

  /**
   * Snapshots the active Game Mode + possessed pawn's movement state for the
   * `?debug` overlay. The possessed pawn's grounded/velocity come from the latest
   * locomotion report (written by the CharacterMovement subsystem or the
   * input-move behavior); the movement mode is the pawn's authored
   * CharacterMovement mode when it is an Actor Script character.
   */
  getGameModeDebugSnapshot(): GameModeDebugSnapshot {
    return buildGameModeDebugSnapshot({
      activeGameModeName: this.activeGameMode?.displayName ?? null,
      possessed: this.gameModeSession?.playerState.pawnEntityId ?? null,
      inputMode: this.inputMode,
      cameraDebug: this.gameModeSession?.getCameraDebug?.(),
      locomotionReportOf: (entityId) => this.locomotionReports.get(entityId),
      movementModeOf: (entityId) => this.possessedMovementMode(entityId),
      positionOf: (entityId) => {
        const transform = this.characterMovement()?.transformOf(entityId) ?? null;
        return transform
          ? [transform.position[0], transform.position[1], transform.position[2]]
          : null;
      },
    });
  }

  getTerrainStreamingSnapshot(): TerrainStreamingSnapshot | null {
    return this.runtimeServices.resolve(worldStreamingService)?.snapshot() ?? null;
  }

  getTerrainDeformationSnapshot(): TerrainDeformationSnapshot | null {
    return this.runtimeServices.resolve(terrainDeformationService)?.snapshot() ?? null;
  }

  getFractureSnapshot(): FractureDebugSnapshot | null {
    return this.runtimeServices.resolve(fractureCommandsService)?.snapshot() ?? null;
  }

  getDeformableSnapshot(): DeformableDebugSnapshot | null {
    return this.runtimeServices.resolve(deformableCommandsService)?.snapshot() ?? null;
  }

  getTerrainTrackDetailSnapshot(): TerrainTrackDetailSnapshot {
    return terrainTrackDetailStats();
  }

  /** Ground under each wheel of the possessed vehicle, resolved the way its surface provider does. */
  getVehicleSurfaceSnapshot(): VehicleSurfaceDebugSnapshot | null {
    const pawn = this.gameModeSession?.playerState.pawnEntityId;
    const state = pawn ? this.physicsSubsystem.vehicleState(pawn) : null;
    if (!pawn || !state) return null;
    return {
      vehicle: pawn,
      wheels: state.wheels.map((wheel) => {
        const sink = { sinkDepth: wheel.sinkDepth ?? 0, tractionSlip: wheel.tractionSlip ?? 0 };
        if (!wheel.inContact || wheel.groundEntityId === null || !wheel.contactPoint) {
          return { surface: "air", frictionSlipScale: 1, rollingResistance: 0, ...sink };
        }
        const sampler = this.terrainSurfaceSampler(wheel.groundEntityId);
        const id = sampler
          ? sampler.dominantMaterialAt(wheel.contactPoint)
          : this.physicsSubsystem.colliderPhysicalMaterialId(wheel.groundEntityId) ?? null;
        const sample = (sampler ? sampler.sampleAt(wheel.contactPoint) : resolveSurfaceSample(id)) ?? NEUTRAL_SURFACE_SAMPLE;
        return { surface: id ?? "neutral", frictionSlipScale: sample.frictionSlipScale, rollingResistance: sample.rollingResistance, ...sink };
      }),
    };
  }

  getWorldEnvironmentSnapshot(): WorldEnvironmentState | null {
    const state = this.worldEnvironmentState();
    return state ? structuredClone(state) : null;
  }

  getWorldPartitionSnapshot(): (WorldPartitionSnapshot & {
    models: AssetResidencySnapshot;
    statics: { cells: number; pending: number };
    lights: { used: number; capacity: number };
  }) | null {
    const snapshot = this.runtimeServices.resolve(worldPartitionService)?.snapshot();
    if (!snapshot) return null;
    let pending = 0;
    for (const state of this.liveStaticCells.values()) pending += state.pending.length;
    let parked = 0;
    for (const pool of this.lightPools.values()) parked += pool.length;
    return {
      ...snapshot,
      models: this.modelResidency.snapshot(),
      statics: { cells: this.liveStaticCells.size, pending },
      lights: { used: this.lightPoolCapacity - parked, capacity: this.lightPoolCapacity },
    };
  }

  private updateWorldPartition(): void {
    if (!this.worldPartitionLive) return;
    const pawnId = this.gameModeSession?.playerState.pawnEntityId;
    const pawn = pawnId ? this.transformForEntity(pawnId) : null;
    const position = pawn?.position ?? this.camera.position.toArray();
    const velocity = pawnId ? this.characterMovement()?.velocityOf(pawnId) ?? this.physicsSubsystem.velocityOf(pawnId) : null;
    this.runtimeServices.resolve(worldPartitionService)?.update([{
      position: [position[0], position[2]],
      ...(velocity ? { velocity: [velocity[0], velocity[2]] as const } : {}),
    }]);
    this.processStaticBuildQueue(STATIC_BUILD_BUDGET);
  }

  private async prepareWorldPartitionAroundPawn(): Promise<void> {
    const pawnId = this.gameModeSession?.playerState.pawnEntityId;
    const pawn = pawnId ? this.transformForEntity(pawnId) : null;
    await this.preparePartitionCells(pawn?.position ?? this.camera.position.toArray());
  }

  /** Loads the cells' streamed models behind the loading overlay, then activates them. */
  private async preparePartitionCells(position: readonly number[]): Promise<void> {
    const at: [number, number] = [position[0]!, position[2]!];
    // Painted foliage in range is read and built before play resumes (no pop-in).
    await this.foliageCellStreaming?.prepare(at);
    await this.proceduralFoliageRing?.prepare(at, this.qualitySettings.foliageCullDistanceScale, this.qualitySettings.grassDensity);
    const partition = this.runtimeServices.resolve(worldPartitionService);
    if (!partition) return;
    const keys = partition.prefetchAround(at);
    const owners = keys.map(partitionCellOwner);
    if (!owners.every((owner) => this.modelResidency.isOwnerReady(owner))) {
      this.setLoadingStatus("Loading world cells");
      await this.modelResidency.whenReady(owners);
    }
    partition.prepare(at);
    // Ground the pawn stands on must collide before play resumes.
    this.processStaticBuildQueue(Infinity);
  }

  private async prepareTerrainAroundPawn(): Promise<void> {
    const streaming = this.runtimeServices.resolve(worldStreamingService);
    const pawnId = this.gameModeSession?.playerState.pawnEntityId;
    const pawn = pawnId ? this.transformForEntity(pawnId) : null;
    if (!streaming?.hasTerrain() || !pawn) return;
    const position = [pawn.position[0], pawn.position[2]] as const;
    if (streaming.areaReady(position)) return;
    this.setLoadingStatus("Loading terrain around player");
    await streaming.prepareSpawn(position);
  }

  /**
   * Covers a long mid-play terrain hold (teleport, script move, a vehicle
   * outrunning streaming) with the loading overlay. Input mode is left alone:
   * the hold freezes only the simulation, and the overlay clears on the
   * release frame. A boot/travel overlay already on screen is never taken over.
   */
  private updateTerrainHoldOverlay(held: boolean, nowMs: number): void {
    if (!held) {
      this.terrainHoldSinceMs = null;
      if (this.terrainHoldOverlay) {
        this.terrainHoldOverlay = false;
        this.loadingOverlay?.hide();
      }
      return;
    }
    if (this.terrainHoldSinceMs === null) this.terrainHoldSinceMs = nowMs;
    const queued = this.getTerrainStreamingSnapshot()?.queued ?? 0;
    if (this.terrainHoldOverlay) {
      this.loadingOverlay?.setProgress(0, `${queued} tile(s) streaming`);
      return;
    }
    if (nowMs - this.terrainHoldSinceMs < TERRAIN_HOLD_OVERLAY_DELAY_MS || !this.loadingOverlay || this.loadingOverlay.isVisible) return;
    this.terrainHoldOverlay = true;
    this.loadingOverlay.clearError();
    this.loadingOverlay.setProgress(0, `${queued} tile(s) streaming`);
    this.setLoadingStatus("Loading terrain");
    this.loadingOverlay.show();
  }

  private updateTerrainStreaming(deltaSeconds: number): boolean {
    const streaming = this.runtimeServices.resolve(worldStreamingService);
    if (!streaming?.hasTerrain()) return false;
    const pawnId = this.gameModeSession?.playerState.pawnEntityId;
    const pawn = pawnId ? this.transformForEntity(pawnId) : null;
    const position = pawn?.position ?? this.camera.position.toArray();
    const velocity = pawnId ? this.characterMovement()?.velocityOf(pawnId) ?? this.physicsSubsystem.velocityOf(pawnId) : null;
    const sources = [{ position: [position[0], position[2]] as const }];
    if (velocity) sources.push({ position: [position[0] + velocity[0] * deltaSeconds, position[2] + velocity[2] * deltaSeconds] });
    return streaming.update(sources, this.qualityExtensions.viewDistanceMultiplier ?? 1);
  }

  /**
   * Snapshots the runtime UI host for the `?debug` overlay: the mounted HUD, the
   * active screen stack and the ViewModel store fields the widgets bind to.
   * Returns empty layers before the UI subsystem boots.
   */
  getUiDebugSnapshot(): UiDebugSnapshot {
    return buildUiDebugSnapshot({
      host: this.runtimeServices.resolve(uiDebugService)?.host() ?? null,
      fields: this.uiStore.snapshot(),
      locale: this.localeRegistry?.activeLocale ?? null,
      world: this.runtimeServices.resolve(uiDebugService)?.world() ?? { count: 0, visible: 0 },
    });
  }

  /** Authored CharacterMovement mode of a possessed Actor Script pawn, else null. */
  private possessedMovementMode(entityId: string | null): string | null {
    if (entityId === null) return null;
    const entity = this.actorEntityById.get(entityId);
    if (!entity) return null;
    return readCharacterMovementComponent(entity)?.movementMode ?? null;
  }

  private createInteractionPromptElement(): HTMLDivElement {
    const element = document.createElement("div");
    element.textContent = "Press E Key";
    element.hidden = true;
    element.style.cssText = [
      "position:fixed",
      "left:50%",
      "bottom:16%",
      "transform:translateX(-50%)",
      "z-index:20",
      "padding:8px 12px",
      "border-radius:6px",
      "background:rgba(12,16,22,0.82)",
      "color:#ffffff",
      "font:600 15px system-ui,sans-serif",
      "letter-spacing:0",
      "pointer-events:none",
      "box-shadow:0 6px 18px rgba(0,0,0,0.24)",
    ].join(";");
    document.body.append(element);
    return element;
  }

  private setInteractionPrompt(
    entityId: string,
    _action: string,
    prompt: string | undefined,
    overlapping: boolean,
  ): void {
    if (overlapping) {
      this.activeInteractionPromptEntityId = entityId;
      this.interactionPromptElement.textContent = prompt?.trim() || "Press E Key";
      this.interactionPromptElement.hidden = false;
      return;
    }
    if (this.activeInteractionPromptEntityId !== entityId) return;
    this.activeInteractionPromptEntityId = null;
    this.interactionPromptElement.hidden = true;
  }

  private async loadActiveProjectScene(levelPath?: string): Promise<void> {
    this.beginLoadingUi("Loading project");
    try {
      // The project (manifest + asset loader) is per-runtime, not per-level, so
      // a second load — a fork calling `loadLevel` again — reuses it.
      if (!this.activeProject || !this.assetLoader) {
        this.activeProject = await loadActiveProject();
        this.assetLoader = new AssetLoader(this.activeProject.manifest, this.renderer, {
          onLoaded: (id) => this.loadProgress.markLoaded(id),
          onFailed: (id, error) => this.loadProgress.markFailed(id, describeLoadError(error)),
        });
      }
      await this.buildScene(levelPath ?? this.activeProject.manifest.editor.defaultScene, undefined);
      this.finishLoadingUi();
    } catch (error) {
      // A critical boot failure (project/manifest/layout unreachable) leaves a
      // black canvas; surface an error screen with a Retry (a fresh page load is
      // the safe recovery from a half-built boot).
      console.error("[runtime] boot failed:", error);
      this.loadingOverlay?.showError(
        error instanceof ContentLoadError
          ? `Failed to load the game. ${error.message}`
          : "Failed to load the game. Check your connection and try again.",
        () => {
          if (typeof location !== "undefined") location.reload();
        },
      );
    }
  }

  /** Resets the loading overlay to an empty bar and shows it (boot/travel start). */
  private beginLoadingUi(status: string): void {
    this.loadStartMs = typeof performance !== "undefined" ? performance.now() : 0;
    this.loadingOverlay?.clearError();
    this.loadingOverlay?.setProgress(0, "");
    this.setLoadingStatus(status);
    this.loadingOverlay?.show();
    this.inputMode = "ui";
    this.pointerLook.release();
    this.pointerLook.setMouseCursorVisible(true);
  }

  /** Hides the loading overlay after one painted frame (so the built scene shows first). */
  private finishLoadingUi(): void {
    const hide = (): void => {
      this.loadingOverlay?.hide();
      if (this.debug && typeof performance !== "undefined") {
        const ms = (performance.now() - this.loadStartMs).toFixed(0);
        const snap = this.loadProgress.snapshot();
        console.info(
          `[loading] ready in ${ms}ms — ${snap.loaded} model(s) loaded, ${snap.failed} failed`,
        );
      }
    };
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => requestAnimationFrame(hide));
    } else {
      hide();
    }
  }

  /**
   * The set of model ids this level will load, across all three phases (load
   * groups, layout-referenced meshes, actor meshes), filtered to ids the manifest
   * still knows as loadable meshes. Declared up front so the loading bar's total
   * is accurate and never jumps as later phases discover more work.
   */
  private async collectExpectedModelIds(): Promise<string[]> {
    if (!this.assetLoader || !this.layout) return [];
    const manifest = await this.assetLoader.loadManifest();
    const loadable = new Set(
      manifest.assets.filter((asset) => isModelAssetType(assetType(asset))).map((asset) => asset.id),
    );
    const ids = new Set<string>();
    for (const group of this.layout.loadGroups) {
      for (const record of await this.assetLoader.recordsForGroup(group)) ids.add(record.id);
    }
    for (const id of this.eagerSceneModelAssetIds()) if (loadable.has(id)) ids.add(id);
    for (const entity of this.eagerActorModelEntities()) {
      const renderer = readRenderableMeshComponent(entity);
      if (renderer && loadable.has(renderer.assetId)) ids.add(renderer.assetId);
    }
    return [...ids];
  }

  /**
   * Builds a level's scene graph, physics/behavior world, Game Mode and UI from
   * a layout path. Shared by the initial boot and Level Travel (P2); travel reuses
   * the already-live engine — `startSceneRuntime` re-feeds the subsystems via
   * `setEntities` and re-inits physics (which loads Rapier if this level newly
   * needs it), and no subsystem implements `start()`, so re-running it is safe.
   * `spawnTag` selects a tagged Player Start for the arriving player (travel); the
   * initial boot passes none.
   *
   * Assumes a clean slate — the caller runs {@link teardownScene} before a travel
   * rebuild so no previous scene's objects, entities or subscriptions leak in.
   */
  private async buildScene(layoutPath: string, spawnTag: string | undefined): Promise<void> {
    if (!this.assetLoader || !this.activeProject) return;
    this.behaviorSubsystem.setRegistry(this.createSceneBehaviorRegistry());
    this.layout = await loadRoomLayout(layoutPath);
    this.meshPaintData = await loadMeshPaintData(layoutPath);
    await this.loadDeformableDefs();
    this.activeLevelPath = layoutPath;
    const worldSettings = resolveSceneWorldSettings(this.layout);
    this.gravityY = worldSettings.gravity[1];
    this.killZ = worldSettings.killZ;
    this.authoredViewDistance = worldSettings.viewDistance;
    this.applyViewDistance();
    this.staticDetailCulling?.dispose();
    this.staticDetailCulling = worldSettings.viewDistance !== null || this.layout.worldSettings?.partition?.enabled
      ? new StaticDetailCulling()
      : null;
    this.physicsSubsystem.setGravity(worldSettings.gravity);
    this.ensureDefaultLights();
    // Resolve every placement before model loading; far actors contribute assets
    // but only persistent actors and prepared spawn cells join the live world.
    await this.resolveActorClasses();
    await this.applyPlayerStartSpawn(spawnTag);
    const partition = this.runtimeServices.resolve(worldPartitionService);
    const partitionPosition = partition?.snapshot() ? this.streamingSpawnPosition(spawnTag) : null;
    if (partitionPosition) await this.preparePartitionCells(partitionPosition);
    await this.setupHlodProxies(layoutPath);
    // Declare every model this level will load up front (P4) so the loading bar's
    // total is right before the first GLB streams in; the loader marks each done.
    await this.levelRuntime.build();
    const streaming = this.runtimeServices.resolve(worldStreamingService);
    if (streaming?.hasTerrain()) {
      const position = partitionPosition ?? this.streamingSpawnPosition(spawnTag);
      this.setLoadingStatus("Loading terrain around spawn");
      await streaming.prepareSpawn([position[0], position[2]]);
    }
    // Shape actors persist as `shape:<type>` instances whose synthetic models are
    // not in any loadGroup; register them before the scene is built, or the
    // instanced-model builder throws and aborts scene construction (the editor
    // does the same via registerShapeModelsFromLayout).
    // Resolve material overrides + default slots into the cache before instances
    // build, so createInstancedModel can render the assigned materials (mirrors
    // the editor's material-override path; otherwise Play shows the base mesh).

    /*
        // Marker gizmos (Player Start, Ambient Sound) are editor-only authoring
        // helpers: the runtime never renders the gizmo mesh. It still reads their
        // transform — Player Start as the TPS spawn, Ambient Sound as the emitter
        // point for its (separately-built) audio entity.
    */


    const bytes = await this.assetLoader.totalBytesForGroups(this.layout.loadGroups);
    const materialStats = collectMaterialStats(this.models);
    console.info(
      "[runtime] scene loaded",
      JSON.stringify({
        project: this.activeProject.manifest.name,
        layout: this.layout.name,
        processedAssetBytes: bytes,
        materialStats,
        convertedUnlitMaterials: this.convertedUnlitMaterials,
      }),
    );

    await this.loadCollisionDefs();
    await this.populateAssetUrls();
    // The AI capability's assets and Target Point routes must be resolved before
    // the entity set below derives its controllers — a controller's blackboard
    // schema is read out of those assets as it is built.
    await this.runtimeServices.resolve(aiCommandsService)?.prepareLevel(this.layout);
    const baseDocument = roomLayoutToSceneDocument(this.layout, {
      colliderBox: (assetId, source) => this.colliderBoxFor(assetId, source),
      collisionDefs: this.collisionDefs,
      complexCollisionMeshes: this.complexCollisionMeshes,
    });
    // Append flattened actor-instance entities so physics + behavior derive them
    // alongside the legacy instances/characters/lights.
    // Cell-streamed placements join with their cell; the spawn-range cells are
    // built here, now that collision sidecars are loaded, and take the batch path.
    const bootStaticEntities = this.buildBootStaticCells();
    const sceneDocument: SceneDocument = {
      ...baseDocument,
      entities: [
        ...baseDocument.entities.filter((entity) => !this.isStreamedCellEntity(entity.id)),
        ...bootStaticEntities,
        ...this.actorEntities,
        ...this.landscapeColliderEntities,
        ...this.splineColliderEntities,
      ],
    };
    await startSceneRuntime({
      sceneDocument,
      additionalPhysicsEntities: streaming?.entities() ?? [],
      physics: this.physicsSubsystem,
      moduleSinks: this.runtimeServices.entitySinks(),
      behavior: this.behaviorSubsystem,
      engineApp: this.engineApp,
    });
    streaming?.startSimulation();
    this.worldPartitionLive = partitionPosition !== null;
    this.placedActorModelEntities = [];
    // Auto-play audio/particles must never abort scene start: a single bad cue or
    // emitter cannot be allowed to stop the game mode + UI (lines below) from
    // initialising, which would look like "Play won't start".
    try {
      this.audioCommands()?.playAutoPlay(sceneDocument);
    } catch (error) {
      console.error("[runtime] auto-play audio failed:", error);
    }
    void this.vfxCommands()?.playAutoPlay(sceneDocument);

    // Character skeletal metadata (blend spaces / anim-set) drives the Game Mode's
    // locomotion animator, so attach it to the refs before the session possesses.
    this.setLoadingStatus("Starting");
    await this.attachCharacterSkeletons();
    await this.startGameMode();
    this.setupRuntimeUi();
    // Apply the persisted graphics profile now that the scene's lights + composer
    // exist (shadows, render scale, particle density; post-process already resolved
    // at the seeded profile during build). Runs on every scene build so Level
    // Travel keeps the player's chosen quality.
    this.applyQualitySettings(this.qualitySettings);
    // LOD templates are fork-authored alternatives; apply the current optional
    // quality bias after this level's scene graph has been fully assembled.
    applyLodBias(this.scene, this.qualityExtensions.lodBias);
    this.refreshGraphicsUiFields();
    // Layer 2 modules see the finished level (scene content + engine world) and
    // may add their own scene objects, so they run before the shader warm-up
    // compiles what is visible. The registry isolates module failures itself.
    const runtimeContext = createRuntimeContext({
      mode: this.levelRuntime.mode,
      levelPath: layoutPath,
      scene: this.scene,
      camera: this.camera,
      engineApp: this.engineApp,
      assetLoader: this.assetLoader,
      layout: this.layout,
      sceneDocument,
      services: this.runtimeServices,
    });
    // Say out loud what this level authored that this runtime cannot run: a
    // switched-off capability leaves its authored data inert, and silence there
    // reads as a bug rather than as the opt-out it is (I5).
    reportUnsupportedCapabilities({
      entities: sceneDocument.entities,
      layout: this.layout,
      registered: this.capabilities.ids(),
      hasBehaviorRegistry:
        this.runtimeServices.resolve(behaviorRegistryFactoryService) !== undefined,
    });
    await this.capabilities.levelLoaded(runtimeContext);
    // Layer 3 sees the level last — after every capability it may build on.
    await this.gameModules.levelLoaded(runtimeContext);
    // A save restore (or a module) may have moved the pawn off the spawn area
    // prepared above; finish streaming there while the loading overlay is up.
    await this.prepareTerrainAroundPawn();
    await this.prepareWorldPartitionAroundPawn();
    // Frame decisions begin only after possession and save-restore preparation.
    partition?.startSimulation();
    await this.warmRuntimeShaders();
    this.modelEvictionPaused = false;
  }

  /**
   * Compiles the visible scene's material programs while the loading overlay is
   * still present, moving first-use shader work out of active gameplay.  The
   * renderer's compile pass is a best-effort preload: browser/driver failures
   * must not turn an otherwise valid level boot into a black screen.
   *
   * `compileAsync` only resolves once every program reports `COMPLETION_STATUS_KHR`,
   * which three queries unconditionally — without `KHR_parallel_shader_compile`
   * that query returns null forever, so the promise never settles and the loading
   * overlay hangs on "Warming shaders" for good (software renderers such as
   * SwiftShader, and older drivers, land here). The synchronous `compile` issues
   * exactly the same GPU work; only the readiness poll is unavailable. The
   * timeout then covers the remaining case of a driver that advertises the
   * extension but stalls anyway: a slow warm-up must cost frames, never the boot.
   */
  private async warmRuntimeShaders(): Promise<void> {
    this.setLoadingStatus("Warming shaders");
    try {
      if (!this.renderer.extensions.has("KHR_parallel_shader_compile")) {
        this.renderer.compile(this.scene, this.camera);
        return;
      }
      const warmed = await Promise.race([
        this.renderer.compileAsync(this.scene, this.camera).then(() => true),
        new Promise<boolean>((resolve) => {
          setTimeout(() => resolve(false), SHADER_WARMUP_TIMEOUT_MS);
        }),
      ]);
      if (!warmed) {
        console.warn(
          `[runtime] shader warm-up did not finish within ${SHADER_WARMUP_TIMEOUT_MS} ms; starting anyway`,
        );
      }
    } catch (error) {
      console.warn("[runtime] shader warm-up failed; continuing without preload:", describeLoadError(error));
    }
  }

  /**
   * The save capability's command surface, or undefined when no save module is
   * registered. Resolved at call time so a fork's module set — not this shell —
   * decides whether saving exists at all.
   */
  /**
   * The character movement solver's read side, or undefined when no movement
   * capability is registered — in which case there simply are no solved
   * characters, which every caller here already handles.
   */
  private characterMovement(): CharacterMovementQuery | undefined {
    return this.runtimeServices.resolve(characterMovementQueryService);
  }

  /**
   * Teleports a character: through the solver when one exists (so it does not
   * overwrite the write from its stale local copy next frame), directly to
   * render/physics otherwise.
   */
  private resetCharacterTransform(entityId: string, transform: TransformComponent): void {
    const reset = this.runtimeServices.resolve(characterTransformResetService);
    if (reset) reset(entityId, transform);
    else this.syncEntityTransform(entityId, transform);
  }

  private saveGameCommands(): SaveGameCommands | undefined {
    return this.runtimeServices.resolve(saveGameCommandsService);
  }

  /**
   * The mounted runtime UI host, or undefined when this level authored no UI (or
   * the capability is off). Resolved at call time: every caller treats a missing
   * host as "nothing to close, nothing to show".
   */
  /**
   * The VFX capability's command surface, or undefined when no VFX module is
   * registered — in which case the runtime spawns no particles.
   */
  private vfxCommands(): VfxCommands | undefined {
    return this.runtimeServices.resolve(vfxCommandsService);
  }

  /**
   * The audio capability's command surface, or undefined when no audio module is
   * registered — in which case the runtime is simply silent.
   */
  private audioCommands(): AudioCommands | undefined {
    return this.runtimeServices.resolve(audioCommandsService);
  }

  private uiPresenter(): RuntimeUiPresenter | undefined {
    return this.runtimeServices.resolve(uiPresenterService);
  }

  requestSaveGameLoad(payload: unknown): boolean {
    return this.saveGameCommands()?.requestSaveGameLoad(payload) ?? false;
  }

  /**
   * The player's saved mix preference is the shell's; the live buses are the
   * audio capability's. Without that capability the preference still persists —
   * it simply has nothing to apply to until one is registered.
   */
  setUserAudioBusVolume(bus: AudioBusId, volume: number): boolean {
    const audio = this.audioCommands();
    audio?.setBusVolume(bus, volume);
    const ok = this.userSettingsStore?.setAudioBusVolume(bus, volume) ?? false;
    this.userSettings = this.userSettingsStore?.read() ?? {
      ...this.userSettings,
      audio: {
        busVolumes: {
          ...this.userSettings.audio.busVolumes,
          [bus]: audio?.getBusVolume(bus) ?? volume,
        },
      },
    };
    return ok;
  }

  setUserLocale(locale: string): boolean {
    if (!this.localeRegistry || !this.localeRegistry.availableLocales().includes(locale)) return false;
    this.localeRegistry.setActiveLocale(locale);
    const ok = this.userSettingsStore?.setLocale(locale) ?? false;
    this.userSettings = this.userSettingsStore?.read() ?? { ...this.userSettings, locale };
    return ok;
  }

  /**
   * Selects a graphics quality profile (Ultra/High/Medium/Low/Custom): persists the
   * preference, re-resolves + applies the profile to the live renderer, and refreshes
   * the settings-screen fields with a status line (plan §5.3 — no aggressive popup).
   */
  setGraphicsQualityLevel(level: QualityLevel): boolean {
    // A manual pick ends any pending startup calibration and marks the choice as
    // deliberate, so auto-calibration never overrides it again (Faz 4, §17.3).
    this.startupCalibrationElapsed = null;
    return this.applyAndPersistGraphics(
      { ...this.userSettings.graphics, selectedQualityLevel: level, manuallySelected: true },
      `Quality set to ${qualityLevelLabel(level)}.`,
      true,
    );
  }

  /**
   * Toggles adaptive optimization. This only records the player's intent — the
   * adaptive controller (Faz 6) reads it — so the live quality profile is not
   * re-applied (nothing about the resolved settings changes).
   */
  setGraphicsAdaptive(enabled: boolean): boolean {
    return this.applyAndPersistGraphics(
      { ...this.userSettings.graphics, adaptiveOptimizationEnabled: enabled },
      enabled ? "Adaptive optimization on." : "Adaptive optimization off. Manual profile active.",
      false,
    );
  }

  /** Sets the adaptive frame-time target (30 or 60 FPS); intent-only, like adaptive. */
  setGraphicsTargetFrameRate(fps: 30 | 60): boolean {
    return this.applyAndPersistGraphics(
      { ...this.userSettings.graphics, targetFrameRate: fps },
      `Target frame rate ${fps} FPS.`,
      false,
    );
  }

  /** Restores the template default graphics preferences and re-applies them. The
   * defaults clear the manual + calibrated flags, so startup auto-calibration
   * re-arms (a reset is an explicit "start fresh"). */
  resetGraphicsPreferences(): boolean {
    const ok = this.applyAndPersistGraphics(
      defaultGraphicsPreferences(),
      "Graphics settings restored to defaults.",
      true,
    );
    this.runStartupHintCalibration();
    return ok;
  }

  /** Current player graphics preferences (chosen profile, adaptive, FPS target). */
  getGraphicsPreferences(): GraphicsPreferences {
    return this.userSettings.graphics;
  }

  /**
   * Persists new graphics preferences, optionally re-applies the resolved quality
   * profile to the live renderer (only when the profile itself changed), and
   * refreshes the settings-screen ViewModel fields + status message.
   */
  /**
   * Another tab changed the stored graphics preference — the editor's Quality
   * menu while this Play tab is open. A newly picked profile applies live; a
   * switch back to Auto keeps the current profile (calibration runs at boot).
   */
  private readonly handleUserSettingsStorage = (event: StorageEvent): void => {
    if (event.key !== null && event.key !== "forge.userSettings") return;
    const next = this.userSettingsStore?.read().graphics;
    if (!next) return;
    const previous = this.userSettings.graphics;
    if (
      next.selectedQualityLevel === previous.selectedQualityLevel
      && next.manuallySelected === previous.manuallySelected
      && JSON.stringify(next.customSettings) === JSON.stringify(previous.customSettings)
    ) return;
    this.userSettings = { ...this.userSettings, graphics: next };
    if (next.manuallySelected) {
      this.startupCalibrationElapsed = null;
      this.applyQualityProfile(resolveQualitySettings(next.selectedQualityLevel, next.customSettings));
    }
    this.refreshGraphicsUiFields(`Quality set to ${qualityLevelLabel(next.selectedQualityLevel)}.`);
  };

  private applyAndPersistGraphics(
    graphics: GraphicsPreferences,
    status: string,
    reapplyQuality: boolean,
  ): boolean {
    this.userSettings = { ...this.userSettings, graphics };
    const ok = this.userSettingsStore?.setGraphics(graphics) ?? false;
    if (reapplyQuality) {
      this.applyQualityProfile(
        resolveQualitySettings(graphics.selectedQualityLevel, graphics.customSettings),
      );
    }
    this.refreshGraphicsUiFields(status);
    return ok;
  }

  /**
   * Startup calibration boot step (Faz 4): when the player has neither picked a
   * profile manually nor been calibrated before, applies a hardware-hinted
   * starting profile and arms the one-time first-gameplay measurement pass. Both
   * a manual choice and a prior calibration suppress it — the player's deliberate
   * choice always wins, and a remembered measurement is never redone.
   */
  private runStartupHintCalibration(): void {
    const g = this.userSettings.graphics;
    if (g.manuallySelected || g.startupCalibrated) {
      this.startupCalibrationElapsed = null;
      return;
    }
    const hint = suggestStartingQualityLevel(this.collectHardwareHints());
    // Apply the hinted start only if it differs; keep it non-manual so the
    // measurement pass can still refine it up or down.
    if (hint.level !== g.selectedQualityLevel) {
      // Concrete hinted level, so any stale `customSettings` is dropped (omitted).
      const graphics: GraphicsPreferences = {
        adaptiveOptimizationEnabled: g.adaptiveOptimizationEnabled,
        targetFrameRate: g.targetFrameRate,
        selectedQualityLevel: hint.level,
        allowAdaptiveFineTuning: g.allowAdaptiveFineTuning,
        manuallySelected: g.manuallySelected,
        startupCalibrated: g.startupCalibrated,
      };
      this.userSettings = { ...this.userSettings, graphics };
      this.userSettingsStore?.setGraphics(graphics);
      this.qualitySettings = resolveQualitySettings(hint.level);
      // Keep the adaptive ceiling in sync when the hint moves the profile (the
      // controller is absent on the constructor's first call — seeded right after).
      this.adaptiveController?.setBase(this.qualitySettings);
    }
    // Arm the measurement pass; the update loop counts active-gameplay seconds.
    this.startupCalibrationElapsed = 0;
  }

  /**
   * Counts active-gameplay seconds toward the one-time measurement calibration and
   * fires it once the warm-up window has passed. Only accumulates while actually
   * playing (menus under-load the frame and would skew the measurement); a manual
   * pick or a completed calibration cancels the pending pass.
   */
  private tickStartupCalibration(deltaSeconds: number): void {
    if (this.startupCalibrationElapsed === null) return;
    const g = this.userSettings.graphics;
    if (g.manuallySelected || g.startupCalibrated) {
      this.startupCalibrationElapsed = null;
      return;
    }
    if (this.inputMode !== "game") return;
    this.startupCalibrationElapsed += deltaSeconds;
    if (this.startupCalibrationElapsed < STARTUP_CALIBRATION_SECONDS) return;
    this.startupCalibrationElapsed = null;
    this.applyMeasuredCalibration();
  }

  /**
   * Runs the measurement step: reads the settled frame-time window (warm-up
   * already aged out) and nudges the profile at most one step. The result is
   * always persisted with `startupCalibrated`, so calibration never repeats; the
   * renderer is only re-applied (and a status shown) when the profile changed.
   */
  private applyMeasuredCalibration(): void {
    const g = this.userSettings.graphics;
    const current: ConcreteQualityLevel = isConcreteQualityLevel(g.selectedQualityLevel)
      ? g.selectedQualityLevel
      : "medium";
    const result = calibrateFromMeasurement({
      currentLevel: current,
      metrics: this.frameMetrics.metrics(),
      targetFrameRate: g.targetFrameRate,
    });
    // Concrete measured level, so any stale `customSettings` is dropped (omitted).
    const graphics: GraphicsPreferences = {
      adaptiveOptimizationEnabled: g.adaptiveOptimizationEnabled,
      targetFrameRate: g.targetFrameRate,
      selectedQualityLevel: result.level,
      allowAdaptiveFineTuning: g.allowAdaptiveFineTuning,
      manuallySelected: g.manuallySelected,
      startupCalibrated: true,
    };
    this.userSettings = { ...this.userSettings, graphics };
    this.userSettingsStore?.setGraphics(graphics);
    if (result.changed) {
      this.applyQualityProfile(resolveQualitySettings(result.level));
      this.refreshGraphicsUiFields(
        `Auto quality ${result.direction === "up" ? "raised" : "lowered"} to ${qualityLevelLabel(result.level)}.`,
      );
    }
  }

  /**
   * Ticks the adaptive quality controller (Faz 6): feeds it the settled frame-time
   * window and lets it step quality down under sustained load or back up once
   * stable, applying at most one ladder rung per decision. Held back until the
   * one-time startup measurement is done (so the two don't fight over the profile)
   * and gated on the player's toggle + fine-tune permission, and on active
   * gameplay (light menu frames must not skew the raise timer, plan §17.3). A
   * change drives the reduced/raised settings into the renderer and surfaces a
   * subtle status line (plan §5.3) — the persisted profile is never touched.
   */
  private tickAdaptiveQuality(deltaSeconds: number): void {
    if (this.startupCalibrationElapsed !== null) return;
    // Batch to a seconds-scale cadence: the controller reads trends, and this
    // keeps the frame-time percentile sort off the per-frame hot path.
    this.adaptiveTickAccumulator += deltaSeconds;
    if (this.adaptiveTickAccumulator < ADAPTIVE_TICK_INTERVAL_SECONDS) return;
    const dt = this.adaptiveTickAccumulator;
    this.adaptiveTickAccumulator = 0;
    const g = this.userSettings.graphics;
    const active =
      g.adaptiveOptimizationEnabled &&
      (!g.manuallySelected || g.allowAdaptiveFineTuning) &&
      this.inputMode === "game";
    const update = this.adaptiveController.update({
      metrics: this.frameMetrics.metrics(),
      preferences: g,
      deltaSeconds: dt,
      active,
      classify: () => this.classifyLiveBottleneck(),
    });
    if (update.kind === "none" || !update.settings) return;
    this.applyQualitySettings(update.settings);
    if (update.change) this.refreshGraphicsUiFields(update.change.message);
  }

  /** Live bottleneck verdict for the adaptive controller, with a safe `unknown`
   * fallback before the frame-time window has samples (plan §8, §9.3). */
  private classifyLiveBottleneck(): BottleneckResult {
    return this.getBottleneckSnapshot() ?? { type: "unknown", confidence: 0.2, evidence: ["no signal"] };
  }

  /**
   * Reverts the most recent automatic adaptive change (plan §17.3 one-click undo):
   * restores the last-reduced rung and drives the raised settings, returning true
   * when something was undone. Exposed for a settings-screen "undo" affordance.
   */
  revertLastAdaptiveChange(): boolean {
    const update = this.adaptiveController?.revertLastChange();
    if (!update || !update.settings) return false;
    this.applyQualitySettings(update.settings);
    if (update.change) this.refreshGraphicsUiFields(update.change.message);
    return true;
  }

  /** Adaptive quality state for the `?debug` overlay `quality:` + `last:` lines
   * (§13): the player's profile, whether adaptive is on, how many transient rungs
   * are currently layered, and the most recent automatic change (+ its age). */
  getAdaptiveDebugSnapshot(): AdaptiveDebugSnapshot {
    const g = this.userSettings.graphics;
    return {
      qualityLevel: g.selectedQualityLevel,
      adaptiveEnabled: g.adaptiveOptimizationEnabled,
      reductionDepth: this.adaptiveController?.reductionDepth ?? 0,
      lastChange: this.adaptiveController?.getLastChange() ?? null,
    };
  }

  /**
   * Collects coarse browser hints for {@link suggestStartingQualityLevel} (thin
   * adapter — the reasoning is the pure engine core). Every field degrades to
   * `null` when the global or WebGL extension is unavailable (privacy / headless),
   * which the pure core treats as "no signal".
   */
  private collectHardwareHints(): HardwareHintInputs {
    const nav = typeof navigator !== "undefined" ? navigator : undefined;
    const scr = typeof screen !== "undefined" ? screen : undefined;
    const win = typeof window !== "undefined" ? window : undefined;
    const deviceMemory = (nav as { deviceMemory?: number } | undefined)?.deviceMemory;
    const touch =
      (nav?.maxTouchPoints ?? 0) > 0 ||
      (win !== undefined && "ontouchstart" in win) ||
      (win?.matchMedia?.("(pointer: coarse)").matches ?? false);
    return {
      hardwareConcurrency: nav?.hardwareConcurrency ?? null,
      deviceMemoryGb: typeof deviceMemory === "number" ? deviceMemory : null,
      screenWidth: scr?.width ?? null,
      screenHeight: scr?.height ?? null,
      devicePixelRatio: win?.devicePixelRatio ?? null,
      isTouch: touch,
      webglRenderer: this.readWebglRenderer(),
    };
  }

  /** Reads the unmasked GPU string via WEBGL_debug_renderer_info, or null when the
   * extension is withheld (Firefox privacy, some Safari builds). */
  private readWebglRenderer(): string | null {
    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      if (!ext) return null;
      const value = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as unknown;
      return typeof value === "string" && value.length > 0 ? value : null;
    } catch {
      return null;
    }
  }

  /**
   * Mirrors the current graphics preferences into the UI ViewModel so the graphics
   * settings screen shows the active profile / adaptive state / FPS target, plus an
   * optional one-line status message.
   */
  private refreshGraphicsUiFields(status?: string): void {
    const g = this.userSettings.graphics;
    this.uiStore.setField("graphics.quality", g.selectedQualityLevel);
    this.uiStore.setField("graphics.qualityLabel", `Quality: ${qualityLevelLabel(g.selectedQualityLevel)}`);
    this.uiStore.setField("graphics.adaptive", g.adaptiveOptimizationEnabled);
    this.uiStore.setField("graphics.adaptiveLabel", `Adaptive: ${g.adaptiveOptimizationEnabled ? "On" : "Off"}`);
    this.uiStore.setField("graphics.targetFps", g.targetFrameRate);
    this.uiStore.setField("graphics.targetFpsLabel", `Target: ${g.targetFrameRate} FPS`);
    if (status !== undefined) this.uiStore.setField("graphics.status", status);
  }

  /**
   * Disposes the current scene so a Level Travel rebuild starts from a clean
   * slate, keeping the renderer, camera, engine spine and input/resize listeners
   * (constructor-owned, reused across levels). Because the runtime shares loaded
   * GLTFs through the loader cache, mesh objects that clone or instance a cached
   * model (statics, characters, actors, override clones) are only removed from the
   * graph — their geometry/materials stay cached for the next level. Only
   * scene-owned GPU resources are disposed: InstancedMesh instance buffers,
   * synthetic `shape:` primitive geometry, probe/planar/reflective/blocking
   * objects, sky/cloud domes, reflection targets, light shadow maps, the
   * post-process pipeline and per-scene override materials. Subsystems are emptied
   * immediately so the engine loop ticks an empty world during the async load.
   */
  private teardownScene(): void {
    this.worldPartitionLive = false;
    // Layer 3 first, then Layer 2: each layer drops its per-level state while
    // the world it observed is still intact, before Layer 1 content disappears.
    this.gameModules.levelUnloaded();
    this.capabilities.levelUnloaded();
    // Travel owns the overlay from here; a stale hold flag would hide it.
    this.terrainHoldOverlay = false;
    this.terrainHoldSinceMs = null;
    // Game Mode + UI hosts first: null them before emptying the world so the
    // frame(s) between teardown and rebuild skip their update paths.
    this.gameModeSession?.dispose();
    this.gameModeSession = null;
    this.activeGameMode = null;
    // Widget defs, themes and the two UI hosts belong to `runtimeUiModule`, torn
    // down by `capabilities.levelUnloaded()` at the top of this method.
    this.localeRegistry = null;

    // Empty the subsystems so the engine loop ticks nothing until the rebuild
    // re-feeds them (a half-built scene must never be simulated/animated).
    // (Module-owned subsystems — moving platforms, spline followers, dialogue —
    // were already emptied by `capabilities.levelUnloaded()` at the top.)
    this.animationSubsystem.clear();
    this.physicsSubsystem.setEntities([]);
    this.behaviorSubsystem.setEntities([]);
    this.splineRegistry = createSplineRegistry();

    // Instanced statics: remove each group (their override clones are children,
    // so they leave with it) and dispose only the InstancedMesh instance buffers
    // — the underlying geometry/material is the shared cached GLTF's.
    for (const group of this.instanceGroups.values()) {
      disposeMeshPaintCloneGeometries(group);
      this.scene.remove(group);
    }
    for (const meshes of this.instanceMeshes.values()) {
      for (const mesh of meshes) mesh.dispose();
    }
    this.instanceGroups.clear();
    this.instanceMeshes.clear();
    for (const state of this.liveStaticCells.values()) this.disposeStaticCellBatches(state);
    this.liveStaticCells.clear();
    this.bootStaticCells = [];
    this.partitionStaticCells = new Map();
    this.partitionSplineSegmentCells = new Map();
    this.partitionSplineCells = new Set();
    this.partitionGrid = null;
    this.partitionSplineEntities = new Map();
    this.streamedPlacementKeys = new Set();
    this.streamedStaticAssetIds = new Set();
    this.partitionVolumeCells = new Map();
    this.streamedVolumeIndices = new Set();
    this.partitionLightCells = new Map();
    this.streamedLightIndices = new Set();
    this.lightPoolPeaks = null;
    // Pooled lights are in lightObjects; the light teardown below disposes them.
    this.lightPools.clear();
    this.lightPoolCapacity = 0;
    this.lightPoolExhaustedWarned = false;
    this.assetUvwDefs.clear();
    this.instanceSlots.clear();
    this.dynamicRenderObjects.clear();
    this.instanceOverrideObjects.clear();
    this.collectedInstances.clear();
    this.disposeInstanceProbeMaterials();

    // Reflection captures / planar reflectors / reflective surfaces / blocking
    // volumes: dedicated disposers free their render targets + owned meshes.
    for (const bake of this.reflectionCaptureBakes) {
      if (bake) disposeSphereReflectionCaptureBake(bake);
    }
    this.reflectionCaptureBakes = [];
    for (const reflector of this.reflectionPlaneObjects) {
      this.scene.remove(reflector);
      disposeReflectionPlaneObject(reflector);
    }
    this.reflectionPlaneObjects = [];
    for (const surface of this.reflectiveSurfaceObjects) {
      this.scene.remove(surface);
      disposeReflectiveSurfaceObject(surface);
    }
    this.reflectiveSurfaceObjects = [];
    for (const volume of this.blockingVolumeObjects) {
      this.scene.remove(volume);
      disposeBlockingVolumeObject(volume);
    }
    this.blockingVolumeObjects = [];
    for (const spline of this.splineDebugObjects) {
      this.scene.remove(spline);
      disposeSplineObject(spline);
    }
    this.splineDebugObjects = [];
    for (const group of this.splineGeneratedGroups) disposeSplineGeneratedGroup(group);
    this.splineGeneratedGroups = [];
    this.splineColliderEntities = [];
    for (const object of this.landscapeObjects) {
      this.scene.remove(object);
      disposeLandscapeObject(object);
    }
    this.landscapeObjects = [];
    this.riverWaterBuild += 1;
    this.riverFoamAborter.abort(); this.riverFoam.clear();
    this.lakes?.dispose();
    this.oceans?.dispose(); this.oceans = null;
    this.puddles?.dispose();
    this.terrainSurfaceSamplers.clear();
    for (const object of this.riverWaterObjects) {
      this.scene.remove(object);
      disposeRiverWaterObject(object);
    }
    this.riverWaterObjects = [];
    for (const texture of this.landscapeLayerTextures) texture.dispose();
    this.landscapeLayerTextures = [];
    this.landscapeColliderEntities = [];
    this.landscapeColliderObjects.clear();
    this.foliageCellStreaming?.dispose();
    this.foliageCellStreaming = null;
    this.hlodProxies?.dispose();
    this.hlodProxies = null;
    this.proceduralFoliageRing?.dispose();
    this.proceduralFoliageRing = null;
    this.foliageCellGenerator?.dispose();
    this.foliageCellGenerator = null;
    this.foliageImpostors?.dispose();
    this.foliageImpostors = null;
    this.worldTerrainDocuments.clear();
    if (this.foliageBinding) {
      this.foliageBinding.dispose();
      this.foliageBinding = null;
    }

    // Characters + actor host objects: clones over cached GLTFs, so remove only.
    for (const object of this.characterObjects) this.scene.remove(object);
    this.characterObjects = [];
    this.characterRefs = [];
    for (const object of this.actorObjects.values()) this.scene.remove(object);
    this.actorObjects.clear();
    for (const wire of this.colliderDebugWires.values()) {
      this.scene.remove(wire);
      wire.geometry.dispose();
      (wire.material as LineBasicMaterial).dispose();
    }
    this.colliderDebugWires.clear();
    this.actorMeshScales.clear();
    this.actorEntityById.clear();
    this.actorEntities = [];
    this.placedActorModelEntities = [];
    this.placedActorClasses = [];
    this.spawnCoordinator.reset();
    // Released models wait out the eviction delay, so the next level can reuse them.
    this.modelEvictionPaused = true;
    this.modelResidency.releaseAll();
    this.pinnedModelIds.clear();
    this.partitionCellModelIds = new Map();
    this.streamedModelActorIds = new Set();

    // Lights: remove root (+ target) and free the shadow map.
    for (const record of this.lightObjects) {
      this.scene.remove(record.root);
      if (record.target) this.scene.remove(record.target);
      record.light.dispose();
    }
    this.lightObjects = [];
    this.sunCascades?.dispose();
    this.sun = null;
    this.sunCascadedShadows = false;
    if (this.ambientLight) {
      this.scene.remove(this.ambientLight);
      this.ambientLight = null;
    }

    // Sky / cloud domes own their geometry + shader material; the environment
    // frees them along with the Sky Light capture and `scene.environment`.
    this.environment.teardown();
    this.postProcessPipeline?.dispose();
    this.postProcessPipeline = null;

    // Synthetic `shape:` primitive models are rebuilt per scene, so their geometry
    // is scene-owned (unlike loader-cached GLTFs) and must be disposed here.
    for (const [assetId, gltf] of this.models) {
      if (assetId.startsWith("shape:")) disposeSceneMeshResources(gltf.scene);
    }
    this.models = new Map();

    // Per-scene material/bounds caches (override materials are reloaded per level).
    for (const material of this.materialCache.values()) material.dispose();
    this.materialCache.clear();
    this.materialLoads.clear();
    this.assetMaterialSlots.clear();
    this.localBounds = new Map();
    this.collisionDefs = new Map();
    this.complexCollisionMeshes = new Map();

    this.locomotionReports.clear();
    this.pawnRespawnTransforms.clear();
    this.activeInteractionPromptEntityId = null;
    this.interactionPromptElement.hidden = true;
  }

  /**
   * The shell's half of the runtime UI: the ViewModel fields a HUD binds to.
   * Mounting the widgets themselves is the `runtimeUiModule` capability's job
   * (Phase E), which runs right after this; the authored gameplay rules behind
   * the `game.*` fields belong to the Layer 3 game module (Phase F).
   */
  private setupRuntimeUi(): void {
    if (!this.layout) return;
    // Seed bound fields so the initial render shows values (not blanks/zeroes).
    this.uiStore.setField("player.speed", 0);
    this.uiStore.setField("player.speedLabel", "Speed 0.0 m/s");
    // `save.slots.*` are seeded by the save capability's own level hook.
  }

  /**
   * The reserved widget-message chain the UI capability tries before forwarding
   * a message to gameplay: rules buttons, Level Travel, save slots and user
   * settings. Anything unclaimed here reaches gameplay as a `ui-action`.
   */
  private handleReservedUiMessage(message: string): boolean {
    // Layer 3 first: the game module claims its own rules buttons (`game:*` in
    // the template) before the shell considers its platform-level messages.
    if (this.runtimeServices.resolve(gameUiMessageService)?.(message) === true) return true;
    if (this.handleTravelUiMessage(message)) return true;
    if (this.saveGameCommands()?.handleUiMessage(message)) return true;
    return this.handleSettingsUiMessage(message);
  }

  /**
   * Loads the `.loc.json` localization tables from the manifest into a
   * {@link LocaleRegistry}, then selects the active locale from
   * `worldSettings.locale` (falling back to the first registered table). Returns
   * null when the project authors no locale tables, so non-localized scenes pay
   * nothing. Tables are registered in manifest order for a deterministic default.
   */
  private async loadUiLocaleRegistry(): Promise<LocaleRegistry | null> {
    if (!this.assetLoader) return null;
    const manifest = await this.assetLoader.loadManifest();
    const locAssets = manifest.assets.filter(
      (entry) => assetType(entry) === "ui" && assetPath(entry).endsWith(".loc.json"),
    );
    if (locAssets.length === 0) return null;
    const tables = await Promise.all(
      locAssets.map(async (asset) => {
        try {
          const response = await fetch(projectFileUrl(assetPath(asset)), { cache: "no-cache" });
          if (!response.ok) return null;
          return normalizeUiLocaleTable(await response.json());
        } catch {
          // Missing/malformed locale table: skip it (keys fall back to themselves).
          return null;
        }
      }),
    );
    const registry = new LocaleRegistry();
    for (const table of tables) if (table) registry.register(table);
    if (registry.availableLocales().length === 0) return null;
    const desired = this.layout?.worldSettings?.locale;
    if (desired) registry.setActiveLocale(desired);
    if (this.userSettings.locale) registry.setActiveLocale(this.userSettings.locale);
    return registry;
  }

  private applyUserAudioSettings(settings: UserSettings): void {
    const audio = this.audioCommands();
    if (!audio) return;
    for (const [bus, volume] of Object.entries(settings.audio.busVolumes)) {
      if (isAudioBusId(bus)) audio.setBusVolume(bus, volume);
    }
  }

  /**
   * Routes input as the UI screen stack opens/closes. A screen forces `ui` input
   * (suppressing gameplay) and frees the cursor; closing the last screen re-grabs
   * pointer lock when the active camera uses it (a no-op for right-drag).
   */
  private handleUiScreenStackChange(depth: number): void {
    // Hide the on-screen touch controls behind any open menu/outcome screen so
    // the stick/buttons can't be hit through it (and held input is released).
    this.touchInput?.setVisible(depth === 0);
    // Travel clears the menu stack while the loading overlay still owns input.
    // Re-locking here strands a failed travel's Retry button under a locked cursor.
    if (depth > 0 || this.loadingOverlay?.isVisible) {
      this.inputMode = "ui";
      this.pointerLook.release();
      this.pointerLook.setMouseCursorVisible(true);
    } else {
      this.pointerLook.reengage();
    }
  }

  /**
   * Mounts the on-screen touch controls when the host looks touch-driven (a
   * phone/tablet browser). Desktop pointer/keyboard hosts pay nothing. The
   * controls feed the same action map as keyboard/gamepad.
   */
  private attachTouchControls(canvas: HTMLCanvasElement): void {
    if (!isTouchLikely()) return;
    const host = document.getElementById("ui-overlay") ?? canvas.parentElement ?? document.body;
    this.touchInput = new TouchInputSource(this.inputActions, host);
    this.touchInput.attach();
  }

  /**
   * Feeds the ViewModel store the possessed pawn's live state, then flushes so
   * only widgets bound to a changed field re-render. v1 surfaces the player's
   * planar speed (`player.speed` / `player.speedLabel`); the HUD binds to these.
   */
  private updateUiStore(): void {
    const possessed = this.gameModeSession?.playerState.pawnEntityId ?? null;
    const speed = (possessed ? this.locomotionReports.get(possessed)?.planarSpeed : 0) ?? 0;
    this.uiStore.setField("player.speed", speed);
    this.uiStore.setField("player.speedLabel", `Speed ${speed.toFixed(1)} m/s`);
    this.uiStore.flush();
  }

  /**
   * Intercepts a reserved `travel:` UI widget message so a menu (e.g. "New Game")
   * can start Level Travel (P2). The message is `travel:<layoutPath>` or
   * `travel:<layoutPath>#<spawnTag>` — the path is the destination level, the
   * optional tag picks a Player Start there. Returns true when handled so the
   * message isn't also forwarded to gameplay as a `ui-action`.
   */
  private handleTravelUiMessage(message: string): boolean {
    if (!message.startsWith("travel:")) return false;
    const spec = message.slice("travel:".length);
    const hashIndex = spec.indexOf("#");
    const layoutPath = hashIndex >= 0 ? spec.slice(0, hashIndex) : spec;
    if (!layoutPath) return false;
    const spawnTag = hashIndex >= 0 ? spec.slice(hashIndex + 1) : "";
    this.travelCoordinator.requestLevelTravel(layoutPath, spawnTag || undefined);
    return true;
  }

  /**
   * Captures the current gameplay state into a save payload (read by the save
   * capability through `gameplaySaveStateService`), or null when there is
   * nothing savable yet. Stays in the shell because it reads the live
   * game-mode/behavior/entity state.
   */
  private collectCurrentSaveState(): GameSaveState | null {
    if (!this.activeLevelPath) return null;
    const pawnId = this.gameModeSession?.playerState.pawnEntityId ?? null;
    const playerTransform = pawnId ? this.transformForEntity(pawnId) : null;
    const { toSaved } = createSaveEntityKeys(this.layout?.actors ?? []);
    const drivingVehicleId = this.gameModeSession?.drivingVehicleId ?? null;
    return collectSaveState({
      activeLevelPath: this.activeLevelPath,
      playerTransform,
      persistentState: rekeyEntries(this.behaviorSubsystem.getPersistentStateSnapshot(), toSaved),
      vehicles: rekeyEntries(this.collectSavedVehicles(), toSaved),
      drivingVehicleId: drivingVehicleId === null ? null : toSaved(drivingVehicleId),
      destructibles: rekeyEntries(this.runtimeServices.resolve(fractureCommandsService)?.captureState() ?? [], toSaved),
      deformables: rekeyEntries(this.runtimeServices.resolve(deformableCommandsService)?.captureState() ?? [], toSaved),
    });
  }

  /** Every live vehicle's simulated pose and motion, for the save payload. */
  private collectSavedVehicles(): SavedVehicleState[] {
    const vehicles: SavedVehicleState[] = [];
    for (const entityId of this.physicsSubsystem.vehicleEntityIds()) {
      const transform = this.transformForEntity(entityId);
      const motion = this.physicsSubsystem.vehicleMotion(entityId);
      if (!transform || !motion) continue;
      vehicles.push({
        entityId,
        position: [...transform.position],
        rotation: [...transform.rotation],
        linearVelocity: [...motion.linearVelocity],
        angularVelocity: [...motion.angularVelocity],
        handbrake: motion.handbrake,
        drivetrain: motion.drivetrain,
      });
    }
    // Cars parked in unloaded cells are not live bodies, but they are still part
    // of the world the player left.
    for (const parked of this.streamedActorStates.savedVehicles()) {
      if (!this.actorEntityById.has(parked.entityId)) vehicles.push(parked);
    }
    return vehicles;
  }

  /**
   * Intercepts reserved user-settings widget messages:
   * - `settings:open:graphics` — pushes the graphics settings screen
   * - `settings:graphics:quality:<level>` / `:adaptive:<on|off>` / `:targetfps:<30|60>` / `:reset`
   * - `settings:locale:<locale>`
   * - `settings:audio:<bus>:<volume>`
   */
  private handleSettingsUiMessage(message: string): boolean {
    if (message === "settings:open:graphics") {
      this.uiPresenter()?.pushWidget("graphics-settings");
      return true;
    }
    if (message.startsWith("settings:graphics:")) {
      return this.handleGraphicsSettingsMessage(message.slice("settings:graphics:".length));
    }
    if (message.startsWith("settings:locale:")) {
      const locale = message.slice("settings:locale:".length).trim();
      return locale.length > 0 ? this.setUserLocale(locale) : false;
    }
    if (!message.startsWith("settings:audio:")) return false;
    const spec = message.slice("settings:audio:".length);
    const [bus, rawVolume] = spec.split(":");
    if (!bus || !isAudioBusId(bus)) return false;
    const volume = Number(rawVolume);
    if (!Number.isFinite(volume)) return false;
    this.setUserAudioBusVolume(bus, volume);
    return true;
  }

  /** Routes a `settings:graphics:<spec>` widget message to the graphics setters. */
  private handleGraphicsSettingsMessage(spec: string): boolean {
    if (spec === "reset") return this.resetGraphicsPreferences();
    if (spec.startsWith("quality:")) {
      const level = spec.slice("quality:".length);
      return isQualityLevel(level) ? this.setGraphicsQualityLevel(level) : false;
    }
    if (spec.startsWith("adaptive:")) {
      const value = spec.slice("adaptive:".length);
      if (value !== "on" && value !== "off") return false;
      return this.setGraphicsAdaptive(value === "on");
    }
    if (spec.startsWith("targetfps:")) {
      const fps = Number(spec.slice("targetfps:".length));
      if (fps !== 30 && fps !== 60) return false;
      return this.setGraphicsTargetFrameRate(fps);
    }
    return false;
  }

  /**
   * Drives the spatial-audio listener from the runtime camera each frame, so a
   * spatial cue's PannerNode pans/attenuates relative to where the player looks.
   */
  private updateAudioListener(): void {
    const audio = this.audioCommands();
    if (!audio) return;
    this.camera.getWorldPosition(this.listenerPos);
    this.camera.getWorldDirection(this.listenerDir);
    audio.setListenerPose(
      [this.listenerPos.x, this.listenerPos.y, this.listenerPos.z],
      [this.listenerDir.x, this.listenerDir.y, this.listenerDir.z],
    );
  }

  /**
   * Resolves a world-widget `anchor.entityId` (`actor:<i>` / `character:<i>`) to
   * the entity's live world position, writing into `target`. Returns false when
   * the entity has no render object (e.g. a mesh-less logic actor, or an
   * instanced placement — unsupported for entity anchors), so its billboard hides.
   */
  private resolveEntityWorldPosition(entityId: string, target: Vector3): boolean {
    const actorObject = this.actorObjects.get(entityId);
    if (actorObject) {
      const object = actorObject;
      if (!object) return false;
      object.getWorldPosition(target);
      return true;
    }
    const characterIndex = parseCharacterEntityIndex(entityId);
    if (characterIndex !== null) {
      const object = this.characterObjects[characterIndex];
      if (!object) return false;
      object.getWorldPosition(target);
      return true;
    }
    return false;
  }

  /**
   * Hands this level's characters to the skeletal-animation capability, which
   * attaches each one's authored metadata (blend spaces, anim-set, root motion)
   * — what the Game Mode reads at possession to drive blend-space locomotion.
   * With that module off, `ref.skeleton` stays absent and every consumer falls
   * back to its no-metadata path. The shell owns only the *timing*: after the
   * refs are built, before possession, which is earlier than any capability's
   * level hook.
   */
  private async attachCharacterSkeletons(): Promise<void> {
    await this.runtimeServices
      .resolve(skeletonLibraryService)
      ?.attachToCharacters(this.characterRefs);
  }

  /**
   * Hands this level's manifest to the capabilities that resolve asset ids to
   * URLs — audio (`sound`/`soundCue`) and VFX (`effect`/`texture`) — before
   * anything in the level can play or spawn.
   */
  private async populateAssetUrls(): Promise<void> {
    if (!this.assetLoader) return;
    const manifest = await this.assetLoader.loadManifest();
    this.audioCommands()?.prepareLevel(manifest);
    this.vfxCommands()?.prepareLevel(manifest);
  }

  /**
   * Resolves the Game Mode for this Play boot, caching the result. *Which* modes
   * exist is game content, so the answer comes from the Layer 3 game module's
   * `game-mode-provider` service — the shell drives a mode's lifecycle without
   * knowing the catalog. `null` means no game module is registered (or it
   * publishes no provider): the level still builds and renders in full, nothing
   * is possessed, and the camera stays where the level put it.
   */
  private async resolveActiveGameMode(): Promise<GameModeDefinition | null> {
    if (this.activeGameMode) return this.activeGameMode;
    const provider = this.runtimeServices.resolve(gameModeProviderService);
    if (!provider) return null;
    const mode = await provider.resolve({
      gameModeId: this.layout?.worldSettings?.gameMode,
      loadActorClass: (classRef) => this.loadActorClass(classRef),
    });
    this.activeGameMode = mode;
    return mode;
  }

  /**
   * Anchors / spawns the player a character-possessing Game Mode will possess,
   * before the scene is built so render, physics and behavior all begin at the
   * spawn point. Preference order:
   *  1. An authored player character (legacy `layout.characters`) is moved to the
   *     first Player Start marker (or the origin when none exists).
   *  2. An authored player Actor (a `character` class with CharacterMovement) is
   *     left where it was placed.
   *  3. Otherwise the mode's default pawn is spawned at the Player Start — a
   *     project Game Mode spawns its `pawnClassRef` Actor Script, the built-in TPS
   *     mode spawns its `characterAssetId` legacy character.
   * Synthetic pawns are appended to the in-memory layout only — never persisted.
   * No-op for non-character modes (the default camera mode possesses nothing).
   */
  private async applyPlayerStartSpawn(spawnTag?: string): Promise<void> {
    if (!this.layout) return;
    const mode = await this.resolveActiveGameMode();
    if (!mode || mode.defaultPawn.kind !== "character") return;

    const spawn = computePlayerStartSpawn(this.layout, spawnTag);
    if (spawn) {
      const character = this.layout.characters[spawn.characterIndex];
      if (!character) return;
      character.position = [...spawn.position];
      if (spawn.yawDeg !== null) character.rotation = [0, spawn.yawDeg, 0];
      return;
    }
    // An authored player Actor (character class with movement, not AI-controlled)
    // already is a pawn.
    if (
      [...this.actorEntities, ...this.placedActorModelEntities].some(
        (entity) => readCharacterMovementComponent(entity) && !readAIControllerComponent(entity),
      )
    ) {
      return;
    }
    // No authored player: spawn the mode's default pawn at the Player Start.
    if (mode.defaultPawn.pawnClassRef) {
      await this.spawnDefaultPawnActor(mode.defaultPawn.pawnClassRef, spawnTag);
    } else {
      this.spawnDefaultPlayerPawn(mode.defaultPawn, spawnTag);
    }
  }

  /**
   * Appends the TPS default player pawn to the in-memory layout at the Player
   * Start, so the scene builder, physics and the TPS possession path treat it
   * like an authored player. No-op without a character pawn asset or a Player
   * Start marker. Runtime-only; never persisted.
   */
  private spawnDefaultPlayerPawn(pawn: PawnDefinition, spawnTag?: string): void {
    if (!this.layout) return;
    if (pawn.kind !== "character" || !pawn.characterAssetId) return;
    const start = findPlayerStartTransform(this.layout, spawnTag);
    if (!start) return;
    this.layout.characters.push(
      createDefaultPlayerCharacter(
        { assetId: pawn.characterAssetId, scale: pawn.characterScale, speed: pawn.movement?.speed },
        start.position,
        start.yawDeg,
      ),
    );
  }

  /**
   * Appends a project Game Mode's default pawn Actor Script to the in-memory
   * layout at the Player Start, and resolves its entity so the later model-load,
   * object-build and possession steps treat it like an authored player Actor (it
   * brings its own mesh + capsule + CharacterMovement from the class template).
   * No-op without a Player Start marker. Runtime-only; never persisted.
   */
  private async spawnDefaultPawnActor(classRef: string, spawnTag?: string): Promise<void> {
    if (!this.layout) return;
    const start = findPlayerStartTransform(this.layout, spawnTag);
    if (!start) return;
    const instance: LayoutActorInstance = {
      classRef,
      name: "Player",
      position: [start.position[0], start.position[1], start.position[2]],
      rotation: [0, start.yawDeg ?? 0, 0],
    };
    if (!this.layout.actors) this.layout.actors = [];
    const index = this.layout.actors.length;
    this.layout.actors.push(instance);
    const def = await this.loadActorClass(classRef);
    this.registerActorEntity(actorInstanceToEntity(def, instance, index));
  }

  /**
   * Resolves the layout's selected Game Mode (Unreal's GameMode analogue),
   * spawns + possesses its default pawn, then attaches ambient single-clip
   * animation to every character the mode did not possess. Unknown/absent
   * `worldSettings.gameMode` falls back to the default camera mode.
   */
  private async startGameMode(): Promise<void> {
    this.applyPlayCameraHandoff();
    const mode = await this.resolveActiveGameMode();
    if (mode) {
      const session = mode.createSession(this.createGameModeContext());
      session.spawnDefaultPawn();
      session.possess();
      if (mode.defaultPawn.kind === "character" && !session.playerState.pawnEntityId) {
        // Without this the level silently plays as a free camera.
        console.warn(
          `[game-mode] ${mode.displayName}: no player character to possess, so the level plays without one. ` +
            "Place a Player Start (the mode spawns its default pawn there) or a player character, " +
            "and check that the default pawn's class and mesh exist in the manifest.",
        );
      }
      this.gameModeSession = session;
      this.cachePawnRespawnTransform(session.playerState.pawnEntityId);
    }

    // Characters the Game Mode did not possess keep their single authored clip.
    // With no game module registered that is every character in the level.
    const possessedEntityId = this.gameModeSession?.playerState.pawnEntityId ?? null;
    for (const ref of this.characterRefs) {
      if (ref.entityId === possessedEntityId) continue;
      // An AI-controlled character animates from its locomotion reports, which
      // is the AI-character animation capability's job. With that module off the
      // registration is refused and the character keeps its authored clip below.
      if (ref.isAiControlled && ref.hasCharacterMovement) {
        const animation = this.runtimeServices.resolve(characterAnimationCommandsService);
        if (animation?.registerAiCharacter(ref)) continue;
      }
      const mixer = createSceneCharacterMixer(
        ref.object,
        ref.gltf,
        ref.placement.animation,
        ref.skeleton?.rootMotion,
      );
      if (mixer) {
        this.animationSubsystem.add(mixer, {
          distanceSquared: () => ref.object.position.distanceToSquared(this.camera.position),
        });
      }
    }
  }

  private cachePawnRespawnTransform(entityId: string | null): void {
    if (!entityId) return;
    const base = this.transformForCharacterEntity(entityId);
    if (!base) return;
    const start = this.layout ? findPlayerStartTransform(this.layout) : null;
    const respawn = cloneTransform(base);
    if (start) {
      respawn.position = [...start.position];
      if (start.yawDeg !== null) respawn.rotation = [0, start.yawDeg, 0];
    }
    this.pawnRespawnTransforms.set(entityId, respawn);
  }

  private applyKillZ(): void {
    const entityId = this.gameModeSession?.playerState.pawnEntityId;
    if (!entityId) return;
    const ref = this.characterRefs.find((candidate) => candidate.entityId === entityId);
    if (!ref || ref.object.position.y > this.killZ) return;
    const target = this.pawnRespawnTransforms.get(entityId) ?? this.transformForCharacterEntity(entityId);
    if (!target) return;
    const reset = cloneTransform(target);
    this.locomotionReports.delete(entityId);
    this.resetCharacterTransform(entityId, reset);
  }

  private applySavedPlayerTransform(
    player: SavedPlayerTransform,
    restoredVehicles: ReadonlySet<string>,
  ): void {
    const entityId = this.gameModeSession?.playerState.pawnEntityId;
    if (!entityId) return;
    // A pawn that is itself a vehicle (`forge.vehicle`) came back with its
    // motion from the vehicle list; a save from before that list existed still
    // puts it at the saved spot, at rest.
    if (this.physicsSubsystem.hasVehicle(entityId)) {
      if (restoredVehicles.has(entityId)) return;
      const current = this.transformForEntity(entityId);
      if (!current) return;
      this.puddles?.clearWheelInteractions();
      this.physicsSubsystem.resetVehicle(entityId, {
        position: [...player.position],
        rotation: [0, player.facingYawDeg, 0],
        scale: [...current.scale],
      });
      return;
    }
    const restored = this.teleportCharacterPawn(entityId, player.position, player.facingYawDeg);
    if (restored) this.pawnRespawnTransforms.set(entityId, cloneTransform(restored));
  }

  /**
   * Puts each saved vehicle that still exists in this level back at its saved
   * pose and motion (keeping its current scale). Returns the ids restored.
   */
  private applySavedVehicles(vehicles: readonly SavedVehicleState[]): Set<string> {
    const restored = new Set<string>();
    for (const saved of vehicles) {
      const current = this.transformForEntity(saved.entityId);
      if (!current) {
        // A streamed car whose cell is not loaded comes back, parked, with it.
        if (this.partitionActorIndexById.has(saved.entityId)) this.streamedActorStates.rememberSavedVehicle(saved);
        continue;
      }
      const ok = this.physicsSubsystem.restoreVehicle(
        saved.entityId,
        { position: [...saved.position], rotation: [...saved.rotation], scale: [...current.scale] },
        saved,
      );
      if (ok) restored.add(saved.entityId);
      else console.warn("[runtime] saved vehicle is not a vehicle in this level", saved.entityId);
    }
    return restored;
  }

  /**
   * Seats the player back in the vehicle they were driving. When that cannot
   * happen (the car is gone, or the Game Mode does not board vehicles) the
   * on-foot pawn simply stays where the player transform put it.
   */
  private applySavedVehicleRide(vehicleEntityId: string): void {
    if (this.gameModeSession?.boardVehicle?.(vehicleEntityId)) return;
    console.warn("[runtime] saved vehicle ride could not be restored", vehicleEntityId);
  }

  /**
   * Moves a character to `position` facing `yawDeg`, keeping its scale and tilt:
   * through the movement solver and the behavior layer, so neither writes its
   * stale copy back next frame. Returns the applied transform.
   */
  private teleportCharacterPawn(
    entityId: string,
    position: readonly [number, number, number],
    yawDeg: number,
  ): TransformComponent | null {
    const current = this.transformForEntity(entityId);
    if (!current) return null;
    const moved: TransformComponent = {
      position: [position[0], position[1], position[2]],
      rotation: [current.rotation[0], yawDeg, current.rotation[2]],
      scale: [...current.scale],
    };
    this.locomotionReports.delete(entityId);
    this.behaviorSubsystem.resetEntityTransform(entityId, moved);
    this.resetCharacterTransform(entityId, moved);
    return moved;
  }

  /** Shows/hides a character's or actor's rendered object (Game Mode bridge). */
  private setEntityHidden(entityId: string, hidden: boolean): void {
    const character = this.characterRefs.find((ref) => ref.entityId === entityId);
    if (character) character.object.visible = !hidden;
    else this.setActorObjectVisible(entityId, !hidden);
  }

  /**
   * The live pose. A walking pawn's Transform component keeps its spawn pose, so
   * the character solver is read first; a simulated actor (a crate, a vehicle
   * pawn) is moved by physics, so its body comes before the component too.
   */
  private transformForEntity(entityId: string): TransformComponent | null {
    const solved = this.characterMovement()?.transformOf(entityId);
    if (solved) return solved;
    const character = this.transformForCharacterEntity(entityId);
    if (character) return character;
    const entity = this.actorEntityById.get(entityId);
    if (!entity) return null;
    const simulated = this.physicsSubsystem.simulatedTransform(entityId);
    if (simulated) return simulated;
    const transform = readTransformComponent(entity);
    return transform ? cloneTransform(transform) : null;
  }

  /** Possessed pawn is the gameplay focus; camera position is the safe fallback during boot. */
  private qualityFocusPosition(): readonly [number, number, number] {
    const pawnEntityId = this.gameModeSession?.playerState.pawnEntityId;
    const transform = pawnEntityId ? this.transformForEntity(pawnEntityId) : null;
    return transform
      ? [transform.position[0], transform.position[1], transform.position[2]]
      : [this.camera.position.x, this.camera.position.y, this.camera.position.z];
  }

  private transformForCharacterEntity(entityId: string): TransformComponent | null {
    const ref = this.characterRefs.find((candidate) => candidate.entityId === entityId);
    if (!ref) return null;
    if (ref.entity) {
      const transform = readTransformComponent(ref.entity);
      return transform ? cloneTransform(transform) : null;
    }
    return {
      position: [...ref.placement.position],
      rotation: readRotation(ref.placement),
      scale: readScale(ref.placement),
    };
  }

  /**
   * If the editor's Play button handed off a viewport camera pose, place the
   * runtime camera there before the Game Mode possesses it (the default camera
   * mode then seeds its look angles from this pose). One-shot: opening `/`
   * directly has no handoff and keeps the scene's default framing. The TPS mode
   * overrides the camera each tick, so the handoff only matters for default mode.
   */
  private applyPlayCameraHandoff(): void {
    const pose = consumePlayCameraPose();
    if (!pose) return;
    this.camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    this.camera.quaternion.set(
      pose.quaternion[0],
      pose.quaternion[1],
      pose.quaternion[2],
      pose.quaternion[3],
    );
    this.camera.updateMatrixWorld();
    this.cameraViewTouched = true;
  }

  private createGameModeContext(): GameModeContext {
    return {
      camera: this.camera,
      actions: this.inputActions,
      characters: this.characterRefs,
      getLocomotion: (entityId) => this.locomotionReports.get(entityId),
      staticBlockerAabbs: () => this.physicsSubsystem.staticBlockerAabbs(),
      staticBlockerAabbsNear: (x, z, radius) => this.physicsSubsystem.staticBlockerAabbsNear(x, z, radius),
      addMixer: (mixer) => this.animationSubsystem.add(mixer),
      emitAnimNotify: (entityId, name) =>
        this.behaviorSubsystem.emitScriptMessage("anim-notify", entityId, { name }, entityId),
      spawnRagdoll: (desc, options) => this.physicsSubsystem.spawnRagdoll(desc, options),
      sampleRagdoll: (id) => this.physicsSubsystem.sampleRagdoll(id),
      despawnRagdoll: (id) => this.physicsSubsystem.despawnRagdoll(id),
      vehicles: {
        ids: () => this.physicsSubsystem.vehicleEntityIds(),
        setInput: (entityId, input) => this.physicsSubsystem.setVehicleInput(entityId, input),
        state: (entityId) => this.physicsSubsystem.vehicleState(entityId),
        object: (entityId) => this.actorObjects.get(entityId) ?? null,
        reset: (entityId, transform) => { this.puddles?.clearWheelInteractions(); return this.physicsSubsystem.resetVehicle(entityId, transform); },
      },
      setEntityHidden: (entityId, hidden) => this.setEntityHidden(entityId, hidden),
      setEntityCollisionEnabled: (entityId, enabled) =>
        this.physicsSubsystem.setEntityCollisionEnabled(entityId, enabled),
      teleportCharacter: (entityId, position, yawDeg) => {
        this.teleportCharacterPawn(entityId, position, yawDeg);
      },
      traceCamera: (from, to) => this.physicsSubsystem.traceCamera(from, to),
      onScriptMessage: (type, handler, options) =>
        this.behaviorSubsystem.subscribeScriptMessage(
          type,
          handler,
          options?.target !== undefined ? { target: options.target } : {},
        ),
      markCameraControlled: () => {
        this.cameraViewTouched = true;
      },
      consumeLookDelta: () =>
        this.inputMode === "ui" ? { dx: 0, dy: 0 } : this.pointerLook.consume(),
      getPointerViewport: () =>
        this.inputMode === "ui" ? null : this.pointerCursor.viewportPosition(),
      consumeWheelDelta: () => {
        const notches = this.pointerCursor.consumeWheel();
        return this.inputMode === "ui" ? 0 : notches;
      },
      pickEntityAt: (x, y) => this.pickEntityAt(x, y),
      getInputMode: () => this.inputMode,
      setInputMode: (mode) => {
        this.inputMode = mode;
      },
      setMouseCursorVisible: (visible) => this.pointerLook.setMouseCursorVisible(visible),
      setPointerLookMode: (mode) => this.pointerLook.setMode(mode),
    };
  }

  /**
   * Resolves the entity under a normalized viewport point for the active Game
   * Mode's selection (`GameModeContext.pickEntityAt`).
   *
   * Only *entities* answer: the walk up from the hit object stops at a placed
   * actor (`actorEntityId`) or a character (`characterIndex`), so terrain, walls
   * and other decorative statics pick as null rather than becoming selectable
   * units. Editor picking is a separate, richer surface (`ScenePicker`); this is
   * deliberately the runtime's small one.
   */
  private pickEntityAt(x: number, y: number): RuntimeEntityPick | null {
    // Viewport [0,1] from the top-left -> NDC [-1,1] with +y up.
    this.pickPoint.set(x * 2 - 1, 1 - y * 2);
    this.pickRaycaster.setFromCamera(this.pickPoint, this.camera);
    for (const hit of this.pickRaycaster.intersectObjects(this.scene.children, true)) {
      const entity = this.entityRootOf(hit.object);
      if (!entity) continue;
      return {
        entityId: entity.entityId,
        object: entity.object,
        point: [hit.point.x, hit.point.y, hit.point.z],
      };
    }
    return null;
  }

  /**
   * Nearest ancestor (or self) that is an entity root, with its entity id — but
   * only when nothing on the way up to the scene is hidden.
   *
   * Three's raycaster tests invisible objects too, and the runtime keeps several
   * around (a `hideInGame` collider proxy, debug wireframes). A click must never
   * select through something the player cannot see, so the whole chain is
   * checked in the same walk.
   */
  private entityRootOf(
    object: Object3D,
  ): { readonly entityId: string; readonly object: Object3D } | null {
    let found: { readonly entityId: string; readonly object: Object3D } | null = null;
    for (let node: Object3D | null = object; node; node = node.parent) {
      if (!node.visible) return null;
      if (found) continue;
      const actorEntityId = node.userData.actorEntityId;
      if (typeof actorEntityId === "string") {
        found = { entityId: actorEntityId, object: node };
        continue;
      }
      const characterIndex = node.userData.characterIndex;
      if (typeof characterIndex === "number") {
        found = { entityId: characterEntityId(characterIndex), object: node };
      }
    }
    return found;
  }

  /**
   * World-aligned collider footprint for a placed asset, from its loaded model
   * bounds, so derived colliders match the rendered mesh instead of a unit cube.
   * Returns undefined when bounds are unavailable (adapter falls back to a
   * scaled unit box).
   */
  private colliderBoxFor(assetId: string, source: ColliderTransformSource) {
    const bounds = this.localBounds.get(assetId);
    return bounds ? colliderBoxFromBounds(bounds, source) : undefined;
  }

  /**
   * Loads authored collision sidecars for the layout's assets so the runtime
   * physics collider uses the compound shapes (not the auto bounding box). Only
   * definitions with primitives are kept; missing sidecars fall back silently.
   */
  private async loadCollisionDefs(): Promise<void> {
    if (!this.assetLoader || !this.layout) return;
    const manifest = await this.assetLoader.loadManifest();
    const assetIds = new Set<string>();
    for (const instance of this.layout.instances) assetIds.add(instance.assetId);
    for (const character of this.layout.characters) assetIds.add(character.assetId);
    const defs = new Map<string, AssetCollisionDef>();
    for (const assetId of assetIds) {
      const def = shapeAssetCollisionDef(assetId);
      if (def && assetCollisionDefHasCollider(def)) defs.set(assetId, def);
    }
    await Promise.all(
      [...assetIds].map(async (assetId) => {
        if (defs.has(assetId)) return;
        const asset = manifest.assets.find((entry) => entry.id === assetId);
        if (!asset) return;
        const def = await loadAssetCollision(assetPath(asset));
        if (assetCollisionDefHasCollider(def)) defs.set(assetId, def);
      }),
    );
    this.collisionDefs = defs;
    this.complexCollisionMeshes = computeComplexCollisionMeshes(
      this.models,
      complexAsSimpleAssetIds(defs),
    );
  }

  /** First thing after the layout: every batch, cell batches included, reads these to pick clones. */
  private async loadDeformableDefs(): Promise<void> {
    if (!this.assetLoader || !this.layout) return;
    const manifest = await this.assetLoader.loadManifest();
    const defs = new Map<string, AssetDeformableDef>();
    await Promise.all(this.layout.instances.map(async ({ assetId }) => {
      const asset = manifest.assets.find((entry) => entry.id === assetId);
      if (!asset || !isModelAssetType(assetType(asset))) return;
      const def = await loadAssetDeformable(assetPath(asset));
      if (def?.enabled) defs.set(assetId, def);
    }));
    this.deformableDefs = defs;
  }

  private async loadMissingSceneModels(): Promise<void> {
    if (!this.assetLoader) return;
    const sceneIds = this.eagerSceneModelAssetIds();
    // A static may share a model a spawn-range streamed actor already adopted.
    this.pinModels(sceneIds.filter((assetId) => this.models.has(assetId)));
    const needed = sceneIds.filter((assetId) => !this.models.has(assetId));
    if (needed.length === 0) return;
    // Only load ids the manifest still knows as meshes. A layout can outlive an
    // asset (e.g. a model imported then deleted leaves a dangling placement); such
    // ids are skipped with a warning instead of throwing and blanking the scene.
    const manifest = await this.assetLoader.loadManifest();
    const loadable = new Set(
      manifest.assets.filter((asset) => isModelAssetType(assetType(asset))).map((asset) => asset.id),
    );
    const absent = needed.filter((assetId) => !loadable.has(assetId));
    if (absent.length > 0) {
      console.warn("[runtime] layout references assets absent from the manifest; skipping:", absent);
    }
    const missing = needed.filter((assetId) => loadable.has(assetId));
    if (missing.length === 0) return;
    this.storeModels(await this.assetLoader.loadModels(missing));
  }

  /**
   * Resolves every placed Actor Script class (`layout.actors[].classRef`) and
   * flattens each instance into an entity. Classes are cached by classRef, so the
   * same blueprint placed N times is fetched once. Missing/malformed files
   * normalize to an empty `actor` class (loadActorClass never throws), so one bad
   * reference cannot abort scene construction.
   */
  private async resolveActorClasses(): Promise<void> {
    const actors = this.layout?.actors ?? [];
    this.placedActorClasses = await Promise.all(
      actors.map(async (instance) => {
        // A placement's vehicle overrides may name another asset, so they are
        // layered onto the raw class and resolved per placement.
        const def = instance.vehicleOverrides
          ? await resolveActorVehicleAssets(
            withVehicleOverrides(await this.loadRawActorClass(instance.classRef), instance.vehicleOverrides),
            this.loadVehicleAsset,
          )
          : await this.loadActorClass(instance.classRef);
        return def;
      }),
    );
    const entities = actors.map((instance, index) => actorInstanceToEntity(this.placedActorClasses[index]!, instance, index));
    this.actorEntities = [];
    this.actorEntityById.clear();
    this.placedActorModelEntities = [];
    this.worldPartitionLive = false;
    this.partitionActorIndexById = new Map();
    this.partitionCellByEntityId = new Map();
    this.streamedActorStates.clear();
    this.partitionStaticCells = new Map();
    this.partitionSplineSegmentCells = new Map();
    this.partitionSplineCells = new Set();
    this.partitionGrid = null;
    this.partitionSplineEntities = new Map();
    this.streamedPlacementKeys = new Set();
    this.streamedStaticAssetIds = new Set();
    this.partitionVolumeCells = new Map();
    this.streamedVolumeIndices = new Set();
    this.partitionLightCells = new Map();
    this.streamedLightIndices = new Set();
    this.lightPoolPeaks = null;
    this.bootStaticCells = [];
    const partition = this.runtimeServices.resolve(worldPartitionService);
    const settings = normalizeWorldPartitionSettings(this.layout?.worldSettings?.partition);
    if (!settings.enabled || !partition || !this.layout) {
      for (const entity of entities) this.registerActorEntity(entity);
      return;
    }
    this.placedActorModelEntities = entities;
    const contents = worldPartitionCellContents(this.layout, settings);
    this.partitionGrid = settings.grids.main;
    this.partitionSplineSegmentCells = splineCollisionCells(this.layout.splines ?? [], settings.grids.main);
    for (const segments of this.partitionSplineSegmentCells.values()) {
      for (const key of segments.values()) this.partitionSplineCells.add(key);
    }
    const loadable = await this.loadableModelIds();
    const actorCells = new Map<number, string>();
    const cells = new Map<string, number[]>();
    const cellModels = new Map<string, string[]>();
    const addCellModel = (key: string, assetId: string) => {
      const ids = cellModels.get(key) ?? [];
      if (!ids.includes(assetId)) ids.push(assetId);
      cellModels.set(key, ids);
    };
    this.streamedModelActorIds = new Set();
    for (const [key, content] of contents) {
      for (const index of content.actors) {
        actorCells.set(index, key);
        this.partitionActorIndexById.set(actorInstanceEntityId(index), index);
        this.partitionCellByEntityId.set(actorInstanceEntityId(index), key);
        const indices = cells.get(key) ?? [];
        indices.push(index);
        cells.set(key, indices);
        const entity = entities[index]!;
        const assetId = readRenderableMeshComponent(entity)?.assetId;
        if (!assetId || !loadable.has(assetId) || !actorModelStreams(this.placedActorClasses[index]!, entity)) continue;
        this.streamedModelActorIds.add(entity.id);
        addCellModel(key, assetId);
      }
      if (content.blockingVolumes.length > 0) {
        this.partitionVolumeCells.set(key, content.blockingVolumes);
        for (const index of content.blockingVolumes) this.streamedVolumeIndices.add(index);
      }
      if (content.lights.length > 0) {
        this.partitionLightCells.set(key, content.lights);
        for (const index of content.lights) this.streamedLightIndices.add(index);
      }
      if (content.instances.length === 0) continue;
      this.partitionStaticCells.set(key, content.instances);
      for (const { group, placement } of content.instances) {
        const assetId = this.layout.instances[group]!.assetId;
        this.partitionCellByEntityId.set(instanceEntityId(assetId, placement), key);
        this.streamedPlacementKeys.add(overrideObjectKey(assetId, placement));
        this.streamedStaticAssetIds.add(assetId);
        if (loadable.has(assetId)) addCellModel(key, assetId);
      }
    }
    this.partitionCellModelIds = cellModels;
    this.lightPoolPeaks = this.streamedLightIndices.size > 0
      ? streamedLightPeaks(this.layout, contents, settings.grids.main)
      : null;
    entities.forEach((entity, index) => { if (!actorCells.has(index)) this.registerActorEntity(entity); });
    partition.configure(settings.grids.main, cells, {
      activate: (index) => this.activatePartitionActor(index),
      deactivate: (index) => this.deactivatePartitionActor(index),
      isLive: (index) => this.actorEntityById.has(actorInstanceEntityId(index)),
      cellChanged: (key, active) => {
        if (active) this.activateStaticCell(key);
        else {
          this.deactivateStaticCell(key);
          for (const listener of this.cellUnloadedListeners) listener(key);
        }
      },
      prefetch: (key, wanted) => {
        if (wanted) this.modelResidency.setOwner(partitionCellOwner(key), this.partitionCellModelIds.get(key) ?? []);
        else this.modelResidency.releaseOwner(partitionCellOwner(key));
      },
      isReady: (key) => this.modelResidency.isOwnerReady(partitionCellOwner(key)),
    }, this.debug, {
      occupiedCells: [
        ...this.partitionStaticCells.keys(), ...this.partitionVolumeCells.keys(), ...this.partitionLightCells.keys(),
        ...this.partitionSplineCells,
      ],
    });
  }

  /** Whether any World Partition cell streams this asset's static placements. */
  private streamsAssetModel(assetId: string): boolean {
    return this.streamedStaticAssetIds.has(assetId);
  }

  /**
   * Compiles the instanced programs a cell batch of this model will use, against
   * the live scene's lights, so the frame its cell activates does not stall on
   * shader compilation (spike S0: 60–95 ms for a cold cell).
   */
  private async warmInstancedPrograms(gltf: GLTF): Promise<void> {
    const probe = new Group();
    const temporary: InstancedMesh[] = [];
    gltf.scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const instanced = new InstancedMesh(object.geometry, object.material, 1);
      setMeshCastShadow(instanced, this.staticObjectsCastShadow());
      instanced.receiveShadow = this.staticObjectsReceiveShadow();
      temporary.push(instanced);
      probe.add(instanced);
    });
    try {
      await this.renderer.compileAsync(probe, this.camera, this.scene);
    } catch {
      // Best effort: an uncompiled program still compiles on first draw.
    } finally {
      for (const mesh of temporary) mesh.dispose();
    }
  }

  /** Static placements and blocking volumes a cell owns join the world with that cell. */
  private isStreamedCellEntity(entityId: string): boolean {
    const volume = /^blockingVolume:(\d+)$/.exec(entityId);
    if (volume) return this.streamedVolumeIndices.has(Number(volume[1]));
    if (this.streamedPlacementKeys.size === 0) return false;
    const instance = parseInstanceEntityId(entityId);
    return instance !== null && this.streamedPlacementKeys.has(overrideObjectKey(instance.assetId, instance.placementIndex));
  }

  /** Model ids the eager build needs: the layout's minus models only cell-streamed placements use. */
  private eagerSceneModelAssetIds(): string[] {
    if (!this.layout || this.streamedPlacementKeys.size === 0) return sceneModelAssetIds(this.layout);
    return sceneModelAssetIds({
      ...this.layout,
      instances: this.layout.instances.map((group) => ({
        ...group,
        placements: group.placements.filter((_, index) =>
          !this.streamedPlacementKeys.has(overrideObjectKey(group.assetId, index))),
      })),
    });
  }

  /**
   * A cell's statics enter the world: render batches now; entities into physics,
   * behavior and modules through the per-frame budget (all at once during
   * boot/restore preparation). Before the level is live, boot cells wait for
   * the scene document so they take the batch path with collision sidecars loaded.
   */
  private activateStaticCell(key: string): void {
    if (this.liveStaticCells.has(key)) return;
    if (!this.partitionStaticCells.has(key) && !this.partitionVolumeCells.has(key) && !this.partitionLightCells.has(key)
      && !this.partitionSplineCells.has(key)) return;
    if (!this.worldPartitionLive) {
      if (!this.bootStaticCells.includes(key)) this.bootStaticCells.push(key);
      return;
    }
    this.buildStaticCell(key);
  }

  private buildBootStaticCells(): Entity[] {
    const entities: Entity[] = [];
    for (const key of this.bootStaticCells) {
      const state = this.buildStaticCell(key);
      state.added = state.pending;
      state.pending = [];
      entities.push(...state.added);
    }
    this.bootStaticCells = [];
    return entities;
  }

  private buildStaticCell(key: string): StaticCellState {
    const layout = this.layout!;
    const byGroup = new Map<number, number[]>();
    for (const { group, placement } of this.partitionStaticCells.get(key) ?? []) {
      const indices = byGroup.get(group) ?? [];
      indices.push(placement);
      byGroup.set(group, indices);
    }
    const state: StaticCellState = { batches: [], volumes: [], lights: [], pending: [], added: [], authored: new Map() };
    state.pending.push(...this.partitionSplineEntities.get(key) ?? []);
    const adapter = {
      colliderBox: (assetId: string, source: ColliderTransformSource) => this.colliderBoxFor(assetId, source),
      collisionDefs: this.collisionDefs,
      complexCollisionMeshes: this.complexCollisionMeshes,
    };
    for (const [groupIndex, indices] of byGroup) {
      const assetId = layout.instances[groupIndex]!.assetId;
      // Bounds and complex collision come with the model, so adopt before deriving colliders.
      this.adoptStreamedModel(assetId);
      const placements: LayoutPlacement[] = [];
      for (const index of indices) {
        const placement = layout.instances[groupIndex]!.placements[index]!;
        const id = instanceEntityId(assetId, index);
        const destroyed = this.behaviorSubsystem.isPersistedDestroyed(id);
        placements.push(destroyed ? { ...placement, hidden: true } : placement);
        if (destroyed) continue;
        const entity = instanceEntityForPlacement(assetId, index, placement, adapter);
        const transform = readTransformComponent(entity);
        if (transform) state.authored.set(id, { position: [...transform.position], rotation: [...transform.rotation] });
        // A body moved before its cell unloaded comes back where it was left.
        const remembered = this.streamedActorStates.take(id);
        if (remembered && transform) {
          entity.components[TRANSFORM_COMPONENT] = {
            ...transform,
            position: [...remembered.position],
            rotation: [...remembered.rotation],
          } as unknown as EntityComponentData;
        }
        state.pending.push(entity);
      }
      if (isMarkerAssetId(assetId)) continue;
      const batch = this.buildInstancedBatch(assetId, placements, indices);
      // Computed while the cell loads, so its first drawn frame does not pay for it.
      for (const mesh of batch.meshes) {
        mesh.computeBoundingSphere();
      }
      this.registerDetailCulling(assetId, batch.group, true);
      this.scene.add(tagSceneSource(batch.group, "static-mesh"));
      state.batches.push({
        group: batch.group,
        meshes: batch.meshes,
        probeMaterials: batch.clonedMaterials,
        keys: indices.map((index) => overrideObjectKey(assetId, index)),
      });
    }
    for (const index of this.partitionVolumeCells.get(key) ?? []) {
      const actor = layout.blockingVolumes![index]!;
      const entity = blockingVolumeEntityForIndex(index, actor);
      if (this.behaviorSubsystem.isPersistedDestroyed(entity.id)) continue;
      state.pending.push(entity);
      const item = this.blockingVolumeItem(actor);
      const object = createRuntimeBlockingVolumeObject(item, actor.color);
      object.visible = item.renderInGame && !item.hidden;
      state.volumes.push(object);
      this.scene.add(tagSceneSource(object, "blocking-volume"));
    }
    for (const index of this.partitionLightCells.get(key) ?? []) {
      const actor = layout.lights![index]!;
      if (actor.hidden) continue;
      const kind = streamedLightKind(actor);
      const record = this.lightPools.get(kind)?.pop();
      if (!record) {
        if (!this.lightPoolExhaustedWarned) {
          this.lightPoolExhaustedWarned = true;
          console.warn(`[world-partition] no pooled ${kind} light left; "${actor.name ?? actor.id}" stays dark`);
        }
        continue;
      }
      assignPooledLight(record, sceneLightItem(actor, index), DEFAULT_SCENE_LIGHT_COLOR);
      state.lights.push({ kind, record });
    }
    this.liveStaticCells.set(key, state);
    return state;
  }

  /**
   * One pool per streamed light kind, sized by the level's peak, created with the
   * eager lights so the light counts every program is compiled for never change.
   */
  private createLightPools(): void {
    const peaks = this.lightPoolPeaks;
    if (!peaks) return;
    for (const kind of STREAMED_LIGHT_KINDS) {
      const size = Math.min(peaks[kind], LIGHT_POOL_CAP);
      if (peaks[kind] > LIGHT_POOL_CAP) {
        console.warn(`[world-partition] up to ${peaks[kind]} streamed ${kind} lights can be near at once; pooling ${LIGHT_POOL_CAP}`);
      }
      const pool: LightObjectRecord[] = [];
      for (let index = 0; index < size; index += 1) {
        const record = createPooledLightObject(kind.startsWith("spot") ? "spot" : "point", kind.endsWith("Shadow"), `pooled-${kind}-${index}`);
        this.scene.add(tagSceneSource(record.root, "light"));
        if (record.target) this.scene.add(record.target);
        this.lightObjects.push(record);
        pool.push(record);
      }
      this.lightPools.set(kind, pool);
      this.lightPoolCapacity += size;
    }
  }

  /** Adds queued cell statics nearest cell first until the frame's budget is spent. */
  private processStaticBuildQueue(budget: number): void {
    let left = budget;
    for (const state of this.liveStaticCells.values()) {
      if (left <= 0) break;
      if (state.pending.length === 0) continue;
      let count = 0;
      while (count < state.pending.length && left > 0) left -= staticEntityWeight(state.pending[count++]!);
      const chunk = state.pending.splice(0, count);
      this.physicsSubsystem.addEntities(chunk);
      // Built before the sinks hear of them: a sink may ask whether a source is live.
      state.added.push(...chunk);
      for (const entity of chunk) {
        this.behaviorSubsystem.addEntity(entity);
        this.runtimeServices.addEntity(entity);
        this.audioCommands()?.playEntityAudio(entity);
        void this.vfxCommands()?.playAutoPlayEntity(entity);
      }
    }
  }

  private deactivateStaticCell(key: string): void {
    this.bootStaticCells = this.bootStaticCells.filter((entry) => entry !== key);
    const state = this.liveStaticCells.get(key);
    if (!state) return;
    this.liveStaticCells.delete(key);
    const ids: string[] = [];
    for (const entity of state.added) {
      this.rememberStreamedStaticPose(entity.id, state.authored.get(entity.id));
      this.behaviorSubsystem.unloadEntity(entity.id);
      this.runtimeServices.removeEntity(entity.id);
      ids.push(entity.id);
    }
    this.physicsSubsystem.removeEntities(ids);
    this.disposeStaticCellBatches(state);
  }

  private disposeStaticCellBatches(state: StaticCellState): void {
    for (const batch of state.batches) {
      this.staticDetailCulling?.release(batch.group);
      disposeMeshPaintCloneGeometries(batch.group);
      this.scene.remove(batch.group);
      for (const mesh of batch.meshes) mesh.dispose();
      for (const material of batch.probeMaterials) material.dispose();
      for (const key of batch.keys) {
        this.instanceSlots.delete(key);
        this.instanceOverrideObjects.delete(key);
        this.collectedInstances.delete(key);
      }
    }
    state.batches = [];
    for (const volume of state.volumes) {
      this.scene.remove(volume);
      disposeBlockingVolumeObject(volume);
    }
    state.volumes = [];
    for (const { kind, record } of state.lights) {
      assignPooledLight(record, null, DEFAULT_SCENE_LIGHT_COLOR);
      this.lightPools.get(kind)?.push(record);
    }
    state.lights = [];
  }

  /** Like rememberStreamedActorState, for a cell-streamed static placement. */
  private rememberStreamedStaticPose(id: string, authored: { position: Vec3; rotation: Vec3 } | undefined): void {
    const simulated = this.physicsSubsystem.simulatedTransform(id);
    if (!simulated || !authored) {
      this.streamedActorStates.take(id);
      return;
    }
    const kept = this.streamedActorStates.remember(id, { position: simulated.position, rotation: simulated.rotation }, authored);
    if (this.debug && kept) console.info(`[world-partition] remembered ${id} y=${simulated.position[1].toFixed(2)}`);
  }

  private async loadableModelIds(): Promise<Set<string>> {
    const manifest = await this.assetLoader?.loadManifest();
    return new Set(
      manifest?.assets.filter((asset) => isModelAssetType(assetType(asset))).map((asset) => asset.id) ?? [],
    );
  }

  /** Pins models a non-streamed user holds (statics, spawns, effects): no cell may free them. */
  private pinModels(ids: Iterable<string>): void {
    const before = this.pinnedModelIds.size;
    for (const id of ids) if (!id.startsWith("shape:")) this.pinnedModelIds.add(id);
    if (this.pinnedModelIds.size !== before) this.modelResidency.setOwner(PERSISTENT_MODEL_OWNER, this.pinnedModelIds);
  }

  /** Adds eagerly loaded models to the level and pins them. */
  private storeModels(models: ReadonlyMap<string, GLTF>): void {
    for (const [id, model] of models) this.models.set(id, model);
    this.pinModels(models.keys());
  }

  /** Residency load hook: fetches without touching the loading bar; the cell's actors adopt it on activation. */
  private async loadResidentModel(id: string): Promise<void> {
    if (!this.assetLoader) throw new Error("Runtime has no asset loader");
    const gltf = await this.assetLoader.loadModel(id, { reportProgress: false });
    this.residentModels.set(id, gltf);
    if (this.streamsAssetModel(id)) {
      // Final materials first (idempotent), so the warmed programs are the ones drawn.
      convertUnlitModelMaterialsToLit(new Map([[id, gltf]]));
      await this.warmInstancedPrograms(gltf);
    }
    if (this.debug) console.info(`[world-partition] loaded model ${id}`);
  }

  /** Residency evict hook: nothing owns the model, so no live object renders it. */
  private evictResidentModel(id: string): void {
    const gltf = this.residentModels.get(id);
    this.residentModels.delete(id);
    if (!gltf) return;
    this.assetLoader?.forgetModel(id);
    if (this.models.get(id) === gltf) {
      this.models.delete(id);
      this.localBounds.delete(id);
      this.complexCollisionMeshes.delete(id);
    }
    disposeGltfResources(gltf);
    if (this.debug) console.info(`[world-partition] evicted model ${id}`);
  }

  /** Makes a cell-owned model renderable for an actor about to activate. */
  private adoptStreamedModel(assetId: string): void {
    if (this.models.has(assetId)) return;
    const gltf = this.residentModels.get(assetId);
    // Failed (or never requested) loads leave the actor mesh-less, as eager loading does.
    if (!gltf) return;
    const models = new Map([[assetId, gltf]]);
    convertUnlitModelMaterialsToLit(models);
    const uvw = this.assetUvwDefs.get(assetId);
    if (uvw) applyAssetUvwMapping(gltf.scene, uvw);
    const bounds = computeModelLocalBounds(models).get(assetId);
    if (bounds) this.localBounds.set(assetId, bounds);
    const def = this.collisionDefs.get(assetId);
    if (def && complexAsSimpleAssetIds(new Map([[assetId, def]])).size > 0) {
      const mesh = computeComplexCollisionMeshes(models, new Set([assetId])).get(assetId);
      if (mesh) this.complexCollisionMeshes.set(assetId, mesh);
    }
    this.models.set(assetId, gltf);
  }

  /** Shared by actor preparation and terrain's boot preparation. */
  private streamingSpawnPosition(spawnTag?: string): readonly [number, number, number] {
    // A vehicle pawn is the level's first Vehicle actor, wherever it was placed:
    // load the ground and cells under it, not around the Player Start or the camera.
    if (this.activeGameMode?.defaultPawn.kind === "vehicle") {
      const vehicle = this.firstVehicleActorPosition();
      if (vehicle) return vehicle;
    }
    const hasPawn = this.activeGameMode?.defaultPawn.kind === "character";
    const spawn = hasPawn && this.layout ? computePlayerStartSpawn(this.layout, spawnTag) : null;
    const actor = hasPawn ? [...this.placedActorModelEntities, ...this.actorEntities]
      .find((entity) => readCharacterMovementComponent(entity) && !readAIControllerComponent(entity)) : undefined;
    return spawn?.position ?? (actor ? readTransformComponent(actor)?.position : undefined) ?? this.camera.position.toArray();
  }

  /** Where the level's first `Vehicle` actor is placed, in level order (cell actors included). */
  private firstVehicleActorPosition(): [number, number, number] | null {
    const actors = this.layout?.actors ?? [];
    for (let index = 0; index < actors.length; index += 1) {
      const def = this.placedActorClasses[index];
      if (!def) continue;
      const entity = actorInstanceToEntity(def, actors[index]!, index);
      if (entity.components[VEHICLE_COMPONENT] === undefined) continue;
      const position = readTransformComponent(entity)?.position;
      if (position) return [position[0], position[1], position[2]];
    }
    return null;
  }

  private activatePartitionActor(index: number): void {
    const id = actorInstanceEntityId(index);
    if (this.actorEntityById.has(id) || this.behaviorSubsystem.isPersistedDestroyed(id)) return;
    const instance = this.layout?.actors?.[index];
    const def = this.placedActorClasses[index];
    if (!instance || !def) return;
    const entity = actorInstanceToEntity(def, instance, index);
    const assetId = readRenderableMeshComponent(entity)?.assetId;
    if (assetId && this.streamedModelActorIds.has(id)) this.adoptStreamedModel(assetId);
    // A body or car moved before its cell unloaded comes back where it was left.
    const remembered = this.streamedActorStates.take(id);
    const authored = readTransformComponent(entity);
    if (remembered && authored) {
      entity.components[TRANSFORM_COMPONENT] = {
        ...authored,
        position: [...remembered.position],
        rotation: [...remembered.rotation],
      } as unknown as EntityComponentData;
      if (this.debug) console.info(`[world-partition] restored ${id} y=${remembered.position[1].toFixed(2)}`);
    }
    this.registerActorEntity(entity);
    // Boot entities take the ordinary batch path, including first-tick BeginPlay.
    if (!this.worldPartitionLive) return;
    this.addActorObject(entity);
    this.physicsSubsystem.addEntity(entity);
    const placed = readTransformComponent(entity);
    if (remembered?.vehicle && placed) {
      this.physicsSubsystem.restoreVehicle(id, placed, {
        linearVelocity: [0, 0, 0],
        angularVelocity: [0, 0, 0],
        handbrake: remembered.vehicle.handbrake,
        drivetrain: remembered.vehicle.drivetrain,
      });
    }
    this.behaviorSubsystem.addEntity(entity);
    this.runtimeServices.addEntity(entity);
    this.audioCommands()?.playEntityAudio(entity);
    void this.vfxCommands()?.playAutoPlayEntity(entity);
  }

  /** Brings a cell-streamed actor live ahead of its cell (it stays until its cell unloads). */
  private activateStreamedActor(entityId: string): void {
    const index = this.partitionActorIndexById.get(entityId);
    if (index !== undefined) this.activatePartitionActor(index);
  }

  private deactivatePartitionActor(index: number): void {
    const id = actorInstanceEntityId(index);
    if (!this.actorEntityById.has(id) || id === this.gameModeSession?.playerState.pawnEntityId
      || id === this.gameModeSession?.drivingVehicleId) return;
    this.rememberStreamedActorState(id, index);
    this.behaviorSubsystem.unloadEntity(id);
    // Shared destruction removes module sinks first, then physics/render/registries.
    this.destroyActorEntity(id);
  }

  /**
   * Keeps the pose a simulated body or car is leaving its cell with. Bodies that
   * physics does not move (statics, scripted movers) are not remembered: their
   * authored pose is already the truth when the cell returns.
   */
  private rememberStreamedActorState(id: string, index: number): void {
    const instance = this.layout?.actors?.[index];
    const simulated = this.physicsSubsystem.simulatedTransform(id);
    if (!instance || !simulated) {
      this.streamedActorStates.take(id);
      return;
    }
    const motion = this.physicsSubsystem.vehicleMotion(id);
    const kept = this.streamedActorStates.remember(id, {
      position: simulated.position,
      rotation: simulated.rotation,
      ...(motion ? { vehicle: { handbrake: motion.handbrake, drivetrain: motion.drivetrain } } : {}),
    }, actorInstanceTransform(instance));
    if (this.debug && kept) console.info(`[world-partition] remembered ${id} y=${simulated.position[1].toFixed(2)}`);
  }

  /** Fetches + normalizes an `*.actor.json` class with its vehicle asset resolved, cached by classRef (never throws). */
  private async loadActorClass(classRef: string): Promise<ActorScriptDef> {
    const cached = this.actorClassCache.get(classRef);
    if (cached) return cached;
    const def = await resolveActorVehicleAssets(await this.loadRawActorClass(classRef), this.loadVehicleAsset);
    this.actorClassCache.set(classRef, def);
    return def;
  }

  /** The class as authored — vehicle asset references unexpanded — cached by classRef. */
  private async loadRawActorClass(classRef: string): Promise<ActorScriptDef> {
    const cached = this.rawActorClassCache.get(classRef);
    if (cached) return cached;
    let def: ActorScriptDef;
    try {
      const response = await fetch(projectFileUrl(classRef), { cache: "no-cache" });
      def = normalizeActorScriptDef(response.ok ? await response.json() : {}, classRef);
    } catch {
      def = normalizeActorScriptDef({}, classRef);
    }
    this.rawActorClassCache.set(classRef, def);
    return def;
  }

  private registerActorEntity(entity: Entity): void {
    this.actorEntities = this.actorEntities.filter((candidate) => candidate.id !== entity.id);
    this.actorEntities.push(entity);
    this.actorEntityById.set(entity.id, entity);
  }

  /**
   * Loads the mesh assets referenced by actor classes' MeshRenderer components.
   * Guards against ids that are absent from the manifest or are not loadable
   * meshes (a malformed class reference is logged + skipped, not thrown, so it
   * can't abort the scene). Procedural `shape:<type>` meshes in actors are not
   * supported in this version (manifest assets only).
   */
  private async loadActorMeshModels(entities: readonly Entity[] = this.eagerActorModelEntities()): Promise<void> {
    if (!this.assetLoader) return;
    const needed = new Set<string>();
    const present: string[] = [];
    for (const entity of entities) {
      const renderer = readRenderableMeshComponent(entity);
      if (!renderer) continue;
      if (this.models.has(renderer.assetId)) present.push(renderer.assetId);
      else needed.add(renderer.assetId);
    }
    // Spawned and persistent actors may reuse a cell-owned model; pin it for them.
    this.pinModels(present);
    if (needed.size === 0) return;
    const manifest = await this.assetLoader.loadManifest();
    const loadable: string[] = [];
    for (const id of needed) {
      const record = manifest.assets.find((asset) => asset.id === id);
      if (record && isModelAssetType(assetType(record))) loadable.push(id);
      else console.warn("[runtime] actor mesh asset missing or not a mesh:", id);
    }
    if (loadable.length === 0) return;
    this.storeModels(await this.assetLoader.loadModels(loadable));
  }

  /** Boot actor meshes: everything but the cell-owned models of streamed actors. */
  private eagerActorModelEntities(): Entity[] {
    return [...this.actorEntities, ...this.placedActorModelEntities]
      .filter((entity) => !this.streamedModelActorIds.has(entity.id));
  }

  /**
   * Adds a renderable object for each actor entity that carries a MeshRenderer or
   * a Light, reusing the single-object (character) render path for meshes and an
   * empty host group for light-only actors. Mesh-less, light-less logic/trigger
   * actors get no object but still run as entities (behavior + collider). The
   * object is tracked by instance index so behavior/physics transform syncs find
   * it (see applyEntityTransformToRender); an attached actor light is a child, so
   * it tracks the host as it moves.
   */
  private addActorObjects(): void {
    this.actorEntities.forEach((entity) => this.addActorObject(entity));
  }

  private addActorObject(entity: Entity): void {
    const object = this.buildActorHostObject(entity);
    if (!object) return;
    object.userData.actorEntityId = entity.id;
    this.scene.add(tagSceneSource(object, "actor"));
    this.actorObjects.set(entity.id, object);
    const meshScale = readRenderableMeshComponent(entity)?.scale;
    if (meshScale) this.actorMeshScales.set(entity.id, meshScale);
    this.addColliderDebugWire(entity);
    this.addActorCharacterRef(entity, object);
  }

  /**
   * Adds a green wireframe around a collider-bearing actor's physics collider
   * (unless the Collider opts out with `hideInGame`). The wire matches the
   * authored shape — a capsule outline for capsule colliders, else a box — and is
   * world-space (not parented to the scaled actor object). Its geometry is rebuilt
   * from {@link PhysicsSubsystem.colliderDebugBox} whenever the collider's baked
   * extents change and repositioned every frame, so it traces the actual
   * scale-baked collider and makes collider scaling observable in Play.
   *
   * Debug-only: normal Play (no `?debug`) ships a clean game with no collider
   * wires; add `?debug` to the runtime URL to visualise every collider (actors,
   * characters, and the landscape heightfield). The editor's own authoring view
   * is the separate "Show > Collision" toggle.
   */
  private addColliderDebugWire(entity: Entity): void {
    if (!this.debug) return;
    const collider = readColliderComponent(entity);
    if (!collider || collider.hideInGame === true) return;
    const wire = new LineSegments(
      new BufferGeometry(),
      new LineBasicMaterial({ color: 0x49e6a2, depthTest: false, transparent: true }),
    );
    wire.userData.colliderShape = collider.shape;
    if (collider.primitives?.some((primitive) => primitive.shape === "trimesh" || primitive.shape === "heightfield")) {
      wire.userData.colliderPrimitives = collider.primitives;
      wire.userData.colliderPrimitiveWire = true;
    }
    wire.renderOrder = 999;
    wire.frustumCulled = false;
    this.scene.add(tagSceneSource(wire, "debug"));
    this.colliderDebugWires.set(entity.id, wire);
    this.updateColliderDebugWire(entity.id, wire);
  }

  /** Refreshes every collider debug wire from the current physics collider box. */
  private updateColliderDebugWires(): void {
    for (const [entityId, wire] of this.colliderDebugWires) {
      this.updateColliderDebugWire(entityId, wire);
    }
  }

  private colliderDebugObject(entityId: string): Object3D | undefined {
    return this.actorObjects.get(entityId) ?? this.landscapeColliderObjects.get(entityId);
  }

  private updateColliderDebugWire(entityId: string, wire: LineSegments): void {
    const object = this.colliderDebugObject(entityId);
    const box = this.physicsSubsystem.colliderDebugBox(entityId);
    if (!object || !box) {
      wire.visible = false;
      return;
    }
    wire.visible = true;
    if (wire.userData.colliderPrimitiveWire === true) {
      if (wire.userData.builtPrimitiveWire !== true) {
        wire.geometry.dispose();
        wire.geometry = colliderTrimeshWireGeometry(
          wire.userData.colliderPrimitives as ColliderPrimitive[] | undefined,
        );
        wire.userData.builtPrimitiveWire = true;
      }
      wire.position.copy(object.position);
      wire.rotation.copy(object.rotation);
      wire.scale.set(1, 1, 1);
      return;
    }
    // The baked collider size is static during Play, so rebuild the exact-size
    // outline only when it actually changes (never, in practice, after the first
    // resolve) instead of scaling a unit mesh — a non-uniform scale would distort
    // a capsule's hemispheres.
    const built = wire.userData.builtHalfExtents as [number, number, number] | undefined;
    if (!built || built[0] !== box.halfExtents[0] || built[1] !== box.halfExtents[1] || built[2] !== box.halfExtents[2]) {
      wire.geometry.dispose();
      wire.geometry = colliderWireGeometry(
        wire.userData.colliderShape as ColliderShape,
        box.halfExtents,
      );
      wire.userData.builtHalfExtents = [...box.halfExtents];
    }
    wire.position.set(
      object.position.x + box.center[0],
      object.position.y + box.center[1],
      object.position.z + box.center[2],
    );
  }

  private addActorCharacterRef(entity: Entity, object: Object3D): void {
    const actor = readScriptActorComponent(entity);
    if (!actor) return;
    // An overridden vehicle placement may only have filled the raw cache; parentClass is the same.
    const def = this.actorClassCache.get(actor.classRef) ?? this.rawActorClassCache.get(actor.classRef);
    if (def?.parentClass !== "character") return;
    const renderer = readRenderableMeshComponent(entity);
    const gltf = renderer ? this.models.get(renderer.assetId) : undefined;
    const transform = readTransformComponent(entity);
    if (!gltf) return;
    this.characterRefs.push({
      index: this.characterRefs.length,
      entityId: entity.id,
      object,
      gltf,
      placement: {
        assetId: renderer?.assetId ?? "actor-character",
        ...(entity.name ? { name: entity.name } : {}),
        // A SkeletalMeshComponent's authored clip drives the ambient single-clip
        // mixer for unpossessed characters (startGameMode), matching the scene
        // `layout.characters[]` animation path.
        ...(renderer?.animation ? { animation: renderer.animation } : {}),
        position: transform ? [...transform.position] : [0, 0, 0],
        rotation: transform ? [...transform.rotation] : [0, 0, 0],
        scale: transform ? [...transform.scale] : [1, 1, 1],
      },
      classRef: actor.classRef,
      parentClass: "character",
      hasCharacterMovement: readCharacterMovementComponent(entity) !== undefined,
      isAiControlled: readAIControllerComponent(entity) !== undefined,
      entity,
    });
  }

  /**
   * The host object for an actor instance: its mesh (when a MeshRenderer resolves
   * to a loaded model), else an empty group positioned at the instance transform
   * when the actor carries a Light. Returns null for logic-only actors. Any Light
   * component is attached as a child so it illuminates and tracks the host.
   */
  private buildActorHostObject(entity: Entity): Object3D | null {
    const renderer = readRenderableMeshComponent(entity);
    const gltf = renderer ? this.models.get(renderer.assetId) : undefined;
    const hasLight = readLightComponent(entity) !== undefined;
    let object: Object3D | null = null;
    if (gltf) {
      object = createCharacterSceneObject(gltf, entityCharacterItem(entity));
    } else if (hasLight) {
      const item = entityCharacterItem(entity);
      const group = new Group();
      group.name = item.name;
      group.position.set(item.position[0], item.position[1], item.position[2]);
      applyEulerDegrees(group, item.rotation);
      group.scale.set(item.scale[0], item.scale[1], item.scale[2]);
      group.visible = !item.hidden;
      object = group;
    }
    if (object) attachActorLight(object, entity);
    return object;
  }

  private setActorLightEnabled(entityId: string, enabled: boolean): void {
    const object = this.actorObjects.get(entityId);
    if (!object) return;
    const lights: ThreeLight[] = [];
    object.traverse((child) => {
      if (child instanceof ThreeLight) lights.push(child);
    });
    if (lights.length === 0) return;

    for (const light of lights) {
      if (typeof light.userData.forgeToggleBaseIntensity !== "number") {
        light.userData.forgeToggleBaseIntensity = light.intensity > 0 ? light.intensity : 1;
      }
      light.visible = enabled;
      light.intensity = enabled ? light.userData.forgeToggleBaseIntensity : 0;
    }
  }

  /**
   * Host sink for the generic actor `setVisibility` command (A1): shows/hides an
   * entity's rendered object. Idempotent, so a behavior re-applying a hide after a
   * save restore (the `collectible` pattern) is harmless. Works whether the actor
   * was authored as an Actor Script instance (its own Object3D) or as a plain
   * static-mesh placement (one slot of an InstancedMesh, collapsed to a point;
   * kept collapsed by the per-frame transform sink via `collectedInstances`).
   */
  private setActorObjectVisible = (entityId: string, visible: boolean): void => {
    if (this.actorEntityById.has(entityId)) {
      const object = this.actorObjects.get(entityId);
      if (object) object.visible = visible;
      return;
    }
    const instance = parseInstanceEntityId(entityId);
    if (!instance) return;
    // A material/probe override renders as a clone, not an instanced slot, so
    // toggle that clone directly when present.
    const key = overrideObjectKey(instance.assetId, instance.placementIndex);
    const overrideObject = this.instanceOverrideObjects.get(key);
    if (visible) {
      this.collectedInstances.delete(key);
      if (overrideObject) overrideObject.visible = true;
      // The per-frame transform sink rewrites the slot's matrix next tick, so the
      // pickup reappears at its authored pose once it leaves the hidden set.
    } else {
      // Add to the hidden set first: the per-frame transform sink honours it and
      // re-collapses the slot, so hiding survives the per-frame matrix rewrite.
      this.collectedInstances.add(key);
      if (overrideObject) overrideObject.visible = false;
      this.collapseInstance(instance.assetId, instance.placementIndex);
    }
  };

  /**
   * Host sink for the generic actor `destroy` command (A1): tears down an entity's
   * physics body (so contact queries read empty next frame) and its rendered
   * object. The BehaviorSubsystem has already dropped the entity from its own
   * instance set / indexes / message subscriptions before calling this. The
   * Live actor registries are released as well, allowing a cell to activate again.
   */
  private destroyActorEntity = (entityId: string): void => {
    this.runtimeServices.removeEntity(entityId);
    this.physicsSubsystem.removeEntity(entityId);
    if (this.actorEntityById.has(entityId)) {
      const wire = this.colliderDebugWires.get(entityId);
      if (wire) {
        this.scene.remove(wire);
        wire.geometry.dispose();
        (wire.material as LineBasicMaterial).dispose();
        this.colliderDebugWires.delete(entityId);
      }
      const object = this.actorObjects.get(entityId);
      if (object) {
        this.scene.remove(object);
        this.actorObjects.delete(entityId);
      }
      this.actorMeshScales.delete(entityId);
      this.actorEntityById.delete(entityId);
      this.actorEntities = this.actorEntities.filter((entity) => entity.id !== entityId);
      this.characterRefs = this.characterRefs.filter((ref) => ref.entityId !== entityId);
      return;
    }
    // A plain instanced static placement can't be freed mid-scene without a
    // rebuild, so collapse its slot to a point (renders as destroyed).
    if (parseInstanceEntityId(entityId)) this.setActorObjectVisible(entityId, false);
  };

  /** Collapses one instanced-static slot to a point so it renders invisibly. */
  private collapseInstance(assetId: string, placementIndex: number): void {
    const target = this.instanceSlots.get(overrideObjectKey(assetId, placementIndex));
    if (!target) return;
    for (const mesh of target.meshes) {
      mesh.setMatrixAt(target.slot, COLLAPSED_INSTANCE_MATRIX);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private async applyAssetUvwMappings(): Promise<void> {
    if (!this.assetLoader || !this.layout) return;
    const manifest = await this.assetLoader.loadManifest();
    const assetIds = sceneModelAssetIds(this.layout);
    await Promise.all(
      assetIds.map(async (assetId) => {
        const asset = manifest.assets.find((entry) => entry.id === assetId);
        const gltf = this.models.get(assetId);
        // Cell-streamed models are not loaded yet; they apply the sidecar when adopted.
        if (!asset || (!gltf && !this.streamsAssetModel(assetId))) return;
        const def = await loadAssetUvw(assetPath(asset));
        this.assetUvwDefs.set(assetId, def);
        if (gltf) applyAssetUvwMapping(gltf.scene, def);
      }),
    );
  }

  /**
   * `placementIndices[i]` is `placements[i]`'s index in the merged level's group
   * (identity when the batch holds the whole group); render slots follow `placements`.
   */
  private buildInstancedBatch(
    assetId: string,
    placements: LayoutPlacement[],
    placementIndices: readonly number[] = placements.map((_, index) => index),
  ): { group: Group; meshes: InstancedMesh[]; clonedMaterials: Material[] } {
    const gltf = this.models.get(assetId);
    // A dangling layout placement (asset removed from the manifest) renders
    // nothing rather than aborting the whole scene build.
    if (!gltf) {
      console.warn(`[runtime] skipping placement for unloaded asset: ${assetId}`);
      return { group: new Group(), meshes: [], clonedMaterials: [] };
    }
    const clonedMaterials: Material[] = [];
    // Placements with a material override, a reflection-capture probe envMap or
    // mesh paint are hidden in the instanced mesh and rendered as a separate clone
    // (clone-fallback), matching the editor so Play renders identically. The
    // asset's own material slots are the same for every placement, so they are
    // applied to the instanced batch below rather than forcing clones (a slotted
    // asset used to lose instancing for all its placements).
    const decisions = placements.map((placement, slot) => {
      const placementIndex = placementIndices[slot]!;
      const meshPaint = this.meshPaintData.placements.filter(
        (entry) => entry.target.assetId === assetId && entry.target.placementIndex === placementIndex,
      );
      const materialSlot = placement.materialSlot;
      const materialSlots = materialSlot ? undefined : this.resolveAssetMaterialSlots(assetId);
      const overrideMaterial = materialSlot && this.materialCache.has(materialSlot)
          ? this.materialCache.get(materialSlot)
          : undefined;
      const bake = placement.hidden
        ? null
        : this.probeBakeForPoint(this.placementWorldCenter(assetId, placement));
      return {
        placement,
        overrideMaterial,
        materialSlots,
        bake,
        meshPaint,
        asClone: Boolean(overrideMaterial) || Boolean(bake) || meshPaint.length > 0 || this.deformableDefs.has(assetId),
      };
    });
    const instancedPlacements = decisions.map((decision) =>
      decision.asClone ? { ...decision.placement, hidden: true } : decision.placement,
    );
    const { group, meshes } = buildSceneInstancedModel({
      assetId,
      gltf,
      placements: instancedPlacements,
      castShadow: this.staticObjectsCastShadow(),
      receiveShadow: this.staticObjectsReceiveShadow(),
    });
    // Before the clones join the group: they resolve their own materials.
    const assetSlots = this.resolveAssetMaterialSlots(assetId);
    if (assetSlots) applyMaterialSlotOverrides(group, assetSlots, (materialId) => this.materialCache.get(materialId));
    decisions.forEach((decision, slot) => {
      const placementIndex = placementIndices[slot]!;
      this.instanceSlots.set(overrideObjectKey(assetId, placementIndex), { meshes, slot });
      if (!decision.asClone || decision.placement.hidden) return;
      const object = this.createInstancedCloneObject(
        assetId,
        placementIndex,
        decision.placement,
        gltf,
        decision.overrideMaterial,
        decision.materialSlots,
        decision.bake,
        clonedMaterials,
        decision.meshPaint,
      );
      group.add(object);
      this.instanceOverrideObjects.set(overrideObjectKey(assetId, placementIndex), object);
    });
    applyMaterialWindSway(group, this.windSwayUniforms, clonedMaterials);
    return { group, meshes, clonedMaterials };
  }

  /** The level's own batch for an asset (one per asset), registered for probe rebuilds and teardown. */
  private createInstancedModel(
    assetId: string,
    placements: LayoutPlacement[],
    placementIndices?: readonly number[],
  ): Group {
    const { group, meshes, clonedMaterials } = this.buildInstancedBatch(assetId, placements, placementIndices);
    // A level-wide InstancedMesh is not compact, so it only fades per instance.
    this.registerDetailCulling(assetId, group, false);
    this.instanceGroups.set(assetId, group);
    this.instanceMeshes.set(assetId, meshes);
    this.instanceProbeMaterials.set(assetId, clonedMaterials);
    return group;
  }

  /**
   * Puts a small asset's batch — its InstancedMesh and per-placement clones — on
   * the distance-fade materials (Faz 7e), when the level culls.
   */
  private registerDetailCulling(assetId: string, group: Group, skipWholeInstanced: boolean): void {
    const bounds = this.localBounds.get(assetId);
    if (!this.staticDetailCulling || !bounds || bounds.isEmpty()) return;
    this.staticDetailCulling.register(assetId, bounds.getBoundingSphere(new Sphere()).radius, group, { skipWholeInstanced });
  }

  /**
   * Faz 7f: a World Partition level shows the HLOD proxies `npm run world:build`
   * baked for it. Without an index (or with a stale one) Play still runs; it
   * only warns, since far cells then show nothing (or an outdated proxy).
   */
  private async setupHlodProxies(levelPath: string): Promise<void> {
    const layout = this.layout;
    const partition = layout?.worldSettings?.partition;
    if (!layout || !partition?.enabled) return;
    let index: HlodIndex | null;
    try {
      index = await fetchHlodIndex(levelPath);
    } catch (error) {
      console.warn(`[hlod] ${levelPath}: unreadable HLOD index; far cells show no proxies`, error);
      return;
    }
    if (!index) {
      console.warn(`[hlod] ${levelPath} has no HLOD; far cells show no proxies (npm run world:build -- ${levelPath})`);
      return;
    }
    const settings = normalizeWorldPartitionSettings(partition);
    const contents = worldPartitionCellContents(layout, settings);
    const stale = index.cellSize !== settings.grids.main.cellSize
      ? index.cells.map((entry) => entry.key)
      : index.cells
        .filter((entry) => hlodCellSourceHash(hlodCellPlacements(layout, contents.get(entry.key)?.instances ?? [])) !== entry.sourceHash)
        .map((entry) => entry.key);
    if (stale.length > 0) {
      console.warn(`[hlod] ${levelPath}: ${stale.length} stale HLOD cell(s) (${stale.slice(0, 8).join(", ")}${stale.length > 8 ? ", …" : ""}); rebuild with npm run world:build -- ${levelPath}`);
    }
    this.hlodProxies = new HlodProxies({
      index,
      parent: this.scene,
      load: (key) => loadHlodGeometry(levelPath, key),
    });
  }

  /** The eager batch for an asset: every placement no World Partition cell streams. */
  private createPersistentInstancedModel(assetId: string, placements: LayoutPlacement[]): Group {
    if (this.streamedPlacementKeys.size === 0) return this.createInstancedModel(assetId, placements);
    const indices = placements.map((_, index) => index)
      .filter((index) => !this.streamedPlacementKeys.has(overrideObjectKey(assetId, index)));
    return this.createInstancedModel(assetId, indices.map((index) => placements[index]!), indices);
  }

  /**
   * Applies an asset's authored material-slot overrides to a model a mesh effect
   * is about to instance, so a particle model looks the same as the same asset
   * placed in the level.
   */
  private async applyVfxMeshMaterialSlots(assetId: string, root: Object3D): Promise<void> {
    const manifest =
      this.assetManifest ?? (this.assetLoader ? await this.assetLoader.loadManifest() : null);
    if (!manifest) return;
    let slots = this.assetMaterialSlots.get(assetId);
    if (!slots) {
      const asset = manifest.assets.find((entry) => entry.id === assetId);
      if (!asset) return;
      slots = await loadAssetMaterialSlots(assetPath(asset));
      if (!hasAssignedMaterialSlots(slots)) return;
      this.assetMaterialSlots.set(assetId, slots);
    }
    await Promise.all(
      assignedMaterialSlotIds(slots).map((id) => this.ensureMaterialLoaded(id).catch(() => undefined)),
    );
    applyMaterialSlotOverrides(root, slots, (materialId) => this.materialCache.get(materialId));
  }

  private resolveAssetMaterialSlots(assetId: string): AssetMaterialSlotsDef | undefined {
    const slots = this.assetMaterialSlots.get(assetId);
    return hasAssignedMaterialSlots(slots) ? slots : undefined;
  }

  /**
   * A clone of the asset mesh used for placements excluded from the shared
   * InstancedMesh: those with a material override and/or a reflection-capture probe
   * envMap. The base material is the override (when set) else the GLTF's own; a
   * `bake` clones that base per-mesh and assigns the probe's PMREM envMap. Matches
   * the editor's authoring-time clone so Play renders identically.
   */
  private createInstancedCloneObject(
    assetId: string,
    placementIndex: number,
    placement: LayoutPlacement,
    gltf: GLTF,
    overrideMaterial: Material | undefined,
    materialSlots: AssetMaterialSlotsDef | undefined,
    bake: SphereReflectionCaptureBake | null,
    clonedMaterials: Material[],
    meshPaint: readonly LayoutMeshPaintPlacement[] = [],
  ): Object3D {
    const object = gltf.scene.clone(true);
    object.name = `${assetId}-clone-${placementIndex}`;
    setFixedMatrix(object, composePlacementMatrix(placement));
    object.visible = !(placement.hidden ?? false);
    object.userData.assetId = assetId;
    object.userData.placementIndex = placementIndex;
    const primitiveIndexByMeshName = new Map<string, number>();
    object.traverse((child) => {
      if (!isRenderableMesh(child)) return;
      const meshName = child.name || "__unnamed_mesh";
      const primitiveIndex = primitiveIndexByMeshName.get(meshName) ?? 0;
      primitiveIndexByMeshName.set(meshName, primitiveIndex + 1);
      const paint = meshPaint.find(
        (entry) => entry.target.meshName === meshName && entry.target.primitiveIndex === primitiveIndex,
      );
      if (paint && child.geometry.getAttribute("position")?.count === paint.vertexCount) {
        const geometry = child.geometry.clone();
        geometry.setAttribute("color", new Float32BufferAttribute(paint.colors, 4));
        // `clone()` shares userData with the source: a flag written into it would mark the shared model.
        geometry.userData = { ...geometry.userData, forgeMeshPaintClone: true };
        child.geometry = geometry;
      }
      const applyBake = (source: Material): Material => {
        const chosen = overrideMaterial ?? source;
        const base = placement.color === undefined ? chosen : tintedMaterial(chosen, placement.color, clonedMaterials);
        return bake
          ? assignProbeEnvMapMaterial(
              base,
              bake,
              clonedMaterials,
              this.scene.environment,
              this.scene.environmentIntensity,
            )
          : base;
      };
      if (overrideMaterial || !hasAssignedMaterialSlots(materialSlots)) {
        child.material = resolveMeshMaterialSlots(child.material, undefined, () => undefined, applyBake);
      }
      setMeshCastShadow(child, this.staticObjectsCastShadow());
      child.receiveShadow = this.staticObjectsReceiveShadow();
    });
    if (!overrideMaterial && hasAssignedMaterialSlots(materialSlots)) {
      applyMaterialSlotOverrides(
        object,
        materialSlots,
        (materialId) => this.materialCache.get(materialId),
        (slotMaterial) => {
          const material = placement.color === undefined ? slotMaterial : tintedMaterial(slotMaterial, placement.color, clonedMaterials);
          return bake
            ? assignProbeEnvMapMaterial(
                material,
                bake,
                clonedMaterials,
                this.scene.environment,
                this.scene.environmentIntensity,
              )
            : material;
        },
      );
    }
    return object;
  }

  /** Resolved settings + world transform for a reflection-capture layout actor. */
  private reflectionCaptureItem(
    actor: LayoutSphereReflectionCapture,
  ): SphereReflectionCaptureRenderItem {
    return {
      ...resolveSphereReflectionCapture(actor),
      position: [...actor.position],
      rotation: readRotation(actor),
    };
  }

  /** The baked, visible probes in layout order (the eligible nearest-probe pool). */
  private eligibleProbeBakes(): SphereReflectionCaptureBake[] {
    return this.reflectionCaptureBakes.filter(
      (bake): bake is SphereReflectionCaptureBake => bake !== null,
    );
  }

  /** The baked probe whose influence best covers `point`, or null for global fallback. */
  private probeBakeForPoint(point: Vec3): SphereReflectionCaptureBake | null {
    const bakes = this.eligibleProbeBakes();
    if (bakes.length === 0) return null;
    const index = selectNearestReflectionCapture(
      point,
      bakes.map((bake) => ({ position: bake.position, radius: bake.radius, priority: bake.priority })),
    );
    return index === null ? null : bakes[index]!;
  }

  /** World-space center of a static placement (bounds center if known, else its origin). */
  private placementWorldCenter(assetId: string, placement: LayoutPlacement): Vec3 {
    const matrix = composePlacementMatrix(placement);
    const bounds = this.localBounds.get(assetId);
    const center = bounds ? bounds.getCenter(new Vector3()) : new Vector3();
    center.applyMatrix4(matrix);
    return [center.x, center.y, center.z];
  }

  /** World-space center of an existing scene object (its current bounding box). */
  private objectWorldCenter(object: Object3D): Vec3 {
    const center = new Box3().setFromObject(object).getCenter(new Vector3());
    return [center.x, center.y, center.z];
  }

  private disposeInstanceProbeMaterials(): void {
    for (const materials of this.instanceProbeMaterials.values()) {
      for (const material of materials) material.dispose();
    }
    this.instanceProbeMaterials.clear();
  }

  /**
   * Bakes every visible Sphere Reflection Capture from the fully-built scene, then
   * assigns nearest-probe envMaps for Play (parity with the editor): instance groups
   * are rebuilt so probe-covered placements route to envMap clones (clone-fallback),
   * and characters/actors get an in-place material clone + envMap. Static, one-shot
   * at load — no recapture in Play. There are no editor aids in the runtime scene, so
   * the cubemap render needs no visibility juggling.
   */
  private buildRuntimeReflectionCaptures(): void {
    const captures = this.layout?.reflectionCaptures ?? [];
    this.reflectionCaptureBakes = captures.map(() => null);
    captures.forEach((actor, index) => {
      const item = this.reflectionCaptureItem(actor);
      if (item.hidden) return;
      this.reflectionCaptureBakes[index] = bakeSphereReflectionCapture(
        this.renderer,
        this.scene,
        item,
      );
    });
    if (this.eligibleProbeBakes().length === 0) return;
    this.applyRuntimeReflectionCaptureEnvMaps();
  }

  /** Re-routes instanced statics to probe envMap clones and assigns char/actor envMaps. */
  private applyRuntimeReflectionCaptureEnvMaps(): void {
    if (!this.layout) return;
    this.disposeInstanceProbeMaterials();
    this.instanceOverrideObjects.clear();
    for (const instance of this.layout.instances) {
      if (isMarkerAssetId(instance.assetId)) continue;
      const previous = this.instanceGroups.get(instance.assetId);
      if (previous) {
        this.staticDetailCulling?.release(previous);
        disposeMeshPaintCloneGeometries(previous);
        this.scene.remove(previous);
      }
      this.scene.add(
          tagSceneSource(this.createPersistentInstancedModel(instance.assetId, instance.placements), "static-mesh"),
        );
    }
    const globalEnv = this.scene.environment;
    const globalEnvIntensity = this.scene.environmentIntensity;
    this.characterObjects.forEach((object, index) => {
      const character = this.layout?.characters[index];
      if (!object || !character) return;
      const bake = character.hidden ? null : this.probeBakeForPoint(this.objectWorldCenter(object));
      applyProbeEnvMapToObject(object, bake, globalEnv, globalEnvIntensity);
    });
    for (const [entityId, object] of this.actorObjects) {
      const entity = this.actorEntityById.get(entityId);
      const bake = entity?.tags?.includes("hidden")
        ? null
        : this.probeBakeForPoint(this.objectWorldCenter(object));
      applyProbeEnvMapToObject(object, bake, globalEnv, globalEnvIntensity);
    }
  }

  /** Resolved settings + world transform for a reflection-plane layout actor. */
  private reflectionPlaneItem(actor: LayoutReflectionPlane): ReflectionPlaneRenderItem {
    return {
      ...resolveReflectionPlane(actor),
      position: [...actor.position],
      rotation: readRotation(actor),
      scale: readScale(actor),
    };
  }

  /**
   * Builds the Planar Reflection mirrors (`layout.reflectionPlanes`) for Play —
   * editor parity with {@link SceneApp.buildReflectionPlanes}. Each `Reflector`
   * self-updates via its own `onBeforeRender`, so the render loop never drives it.
   * Called after the Sphere Reflection Capture bake so the flat mirrors never leak
   * into the probe cubemaps (the editor hides them during its bake instead).
   */
  private buildRuntimeReflectionPlanes(): void {
    const planes = this.layout?.reflectionPlanes ?? [];
    planes.forEach((actor) => {
      const reflector = createReflectionPlaneObject(this.reflectionPlaneItem(actor));
      this.reflectionPlaneObjects.push(reflector);
      this.scene.add(tagSceneSource(reflector, "reflection-plane"));
    });
  }

  /** Resolved settings + world transform for a reflective-surface layout actor. */
  private reflectiveSurfaceItem(actor: LayoutReflectiveSurface): ReflectiveSurfaceRenderItem {
    return {
      ...resolveReflectiveSurface(actor),
      position: [...actor.position],
      rotation: readRotation(actor),
      scale: readScale(actor),
    };
  }

  /** A fresh clone of a cached material (surfaces patch their material, so never share). */
  private reflectiveSurfaceMaterial(materialId: string | null): MeshStandardMaterial | null {
    if (!materialId) return null;
    const cached = this.materialCache.get(materialId);
    return cached instanceof MeshStandardMaterial ? (cached.clone() as MeshStandardMaterial) : null;
  }

  /**
   * Builds the Reflective Surface meshes (`layout.reflectiveSurfaces`) for Play —
   * editor parity with {@link SceneApp.buildReflectiveSurfaces}. Materials are
   * preloaded in {@link loadSceneMaterials}, so each surface clones its cached
   * material here. Built after the capture bake so the surfaces don't leak into the
   * probe cubemaps (mirrors the Planar Reflection ordering).
   */
  private buildRuntimeReflectiveSurfaces(): void {
    const surfaces = this.layout?.reflectiveSurfaces ?? [];
    surfaces.forEach((actor) => {
      const item = this.reflectiveSurfaceItem(actor);
      const surface = createReflectiveSurfaceObject(item, this.reflectiveSurfaceMaterial(item.material));
      this.reflectiveSurfaceObjects.push(surface);
      this.scene.add(tagSceneSource(surface, "reflective-surface"));
    });
  }

  /** Resolved brush settings + world transform for a blocking-volume layout actor. */
  private blockingVolumeItem(actor: LayoutBlockingVolume): BlockingVolumeRenderItem {
    return {
      ...resolveBlockingVolume(actor),
      position: [...actor.position],
      rotation: readRotation(actor),
      scale: readScale(actor),
    };
  }

  /**
   * Builds the Blocking Volume grey-boxes (`layout.blockingVolumes`) for Play. Each
   * volume already blocks via its collider (built in the SceneDocument adapter);
   * here it only draws a solid grey-box when `renderInGame` is set — otherwise it
   * stays invisible (the true Unreal BlockingVolume). `hidden` always hides it.
   */
  private buildRuntimeBlockingVolumes(): void {
    const volumes = this.layout?.blockingVolumes ?? [];
    volumes.forEach((actor, index) => {
      if (this.streamedVolumeIndices.has(index)) return;
      const item = this.blockingVolumeItem(actor);
      const object = createRuntimeBlockingVolumeObject(item, actor.color);
      object.visible = item.renderInGame && !item.hidden;
      this.blockingVolumeObjects.push(object);
      this.scene.add(tagSceneSource(object, "blocking-volume"));
    });
  }

  /**
   * Prepares every authored spline for gameplay. Its sampled line is intentionally
   * limited to `?debug`: debug presentation remains editor-only by default and
   * normal Play pays no render-resource cost for spline authoring helpers.
   */
  private buildRuntimeSplines(): void {
    this.splineRegistry = createSplineRegistry(this.layout?.splines);
    for (const actor of this.layout?.splines ?? []) {
      const built = buildSplineInstanceGeneratorGroup({
        actor,
        mode: "runtime",
        models: this.models,
        castShadow: this.staticObjectsCastShadow(),
        receiveShadow: this.staticObjectsReceiveShadow(),
        applyMaterialSlots: (assetId, group) => {
          const slots = this.resolveAssetMaterialSlots(assetId);
          if (slots) applyMaterialSlotOverrides(group, slots, (materialId) => this.materialCache.get(materialId));
        },
      });
      if (!built) continue;
      if (built.missingAssetIds.length > 0) {
        console.warn("[runtime] spline generator mesh asset missing; skipping:", built.missingAssetIds);
      }
      if (!built.group) continue;
      this.splineGeneratedGroups.push(built.group);
      this.scene.add(tagSceneSource(built.group, "spline"));
      this.splineColliderEntities.push(...this.splineDeformColliderEntities(actor, built.group));
    }
    if (!this.debug) return;
    for (const entry of this.splineRegistry.all()) {
      const object = createSplineObject(entry.actor);
      this.splineDebugObjects.push(object);
      this.scene.add(tagSceneSource(object, "spline"));
    }
  }

  /**
   * Emits one static trimesh body per opted-in deform generator, combining its
   * segment chunks. A segmented generator of a World Partition level gets one
   * body per cell instead, filed in {@link partitionSplineEntities}: its cell
   * adds and removes it with the cell's statics, so it is not returned here.
   */
  private splineDeformColliderEntities(actor: LayoutSplineActor, generated: Group): Entity[] {
    const result: Entity[] = [];
    const segmentCells = this.partitionSplineSegmentCells.get(actor.id);
    const streamed = new Set(segmentCells ? streamedSplineCollisionGeneratorIds(actor) : []);
    for (const definition of normalizeSplineGenerators(actor.generators)) {
      if (definition.type !== "deformMesh") continue;
      const generator = resolveSplineDeformMeshGenerator(definition);
      if (!generator.enabled || !generator.runtimeEnabled || !generator.collisionEnabled) continue;
      const chunks = generated.children.filter((child) => child instanceof Group && child.userData.splineGeneratorId === generator.id) as Group[];
      if (!segmentCells || !streamed.has(generator.id)) {
        const entity = splineTrimeshEntity(`spline:${actor.id}:${generator.id}`, `${actor.name} ${generator.id} Collider`, chunks);
        if (entity) result.push(entity);
        continue;
      }
      const byCell = new Map<string, Group[]>();
      for (const chunk of chunks) {
        const cell = segmentCells.get(chunk.userData.splineSegmentIndex as number);
        if (cell !== undefined) byCell.set(cell, [...byCell.get(cell) ?? [], chunk]);
      }
      for (const [cell, cellChunks] of byCell) {
        const entity = splineTrimeshEntity(`spline:${actor.id}:${generator.id}:${cell}`, `${actor.name} ${generator.id} Collider ${cell}`, cellChunks);
        if (!entity) continue;
        this.partitionSplineEntities.set(cell, [...this.partitionSplineEntities.get(cell) ?? [], entity]);
        // A cell already built takes it with its next queued statics.
        this.liveStaticCells.get(cell)?.pending.push(entity);
      }
    }
    return result;
  }

  /**
   * Resolves the per-layer splat inputs (base color + tiling texture) for a
   * landscape's material-assigned paint layers, aligned to `data.layers` order
   * (Play parity with the editor). Layers without a material — or whose material
   * can't be read — carry a null texture and the preset color.
   */
  private async resolveRuntimeLandscapeLayerTextures(
    layers: readonly { id: string; color?: string; material?: string | null }[],
    worldSize: number,
  ): Promise<LandscapeLayerTexture[]> {
    const manifest = this.assetManifest;
    const tiling = Math.min(128, Math.max(1, Math.round(worldSize / 8)));
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const presetById = new Map(LANDSCAPE_DEFAULT_LAYERS.map((preset) => [preset.id as string, preset]));
    return Promise.all(
      layers.map(async (layer) => {
        const presetColor = layer.color ?? presetById.get(layer.id)?.color ?? LANDSCAPE_DEFAULT_LAYERS[0]!.color;
        const resolved =
          manifest && layer.material
            ? await loadForgeMaterialLayer(manifest, layer.material, this.textureLoader, {
                maxAnisotropy,
              })
            : null;
        if (resolved?.texture) this.landscapeLayerTextures.push(resolved.texture);
        if (resolved?.normalTexture) this.landscapeLayerTextures.push(resolved.normalTexture);
        if (resolved?.detailNormalTexture) this.landscapeLayerTextures.push(resolved.detailNormalTexture);
        return {
          id: layer.id,
          texture: resolved?.texture ?? null,
          normalTexture: resolved?.normalTexture ?? null,
          detailNormalTexture: resolved?.detailNormalTexture ?? null,
          ...(resolved?.terrainDetail ? { terrainDetail: resolved.terrainDetail } : {}),
          uvTiling: resolved?.uvTiling ?? { x: 1, y: 1 },
          ...(resolved?.textureScale ? { textureScale: resolved.textureScale } : {}),
          color: resolved?.baseColor ?? presetColor,
          roughness: resolved?.roughness ?? 1,
          roughnessInAlpha: resolved?.roughnessInAlpha ?? false,
          tiling,
        } satisfies LandscapeLayerTexture;
      }),
    );
  }

  private terrainSurfaceSampler(groundEntityId: EntityId): TerrainSurfaceSampler | undefined {
    const actorId = landscapeColliderActorId(groundEntityId);
    return actorId === null ? undefined : this.terrainSurfaceSamplers.get(actorId);
  }

  /** The physical material a wheel's effects/sounds follow: a terrain's heaviest layer, else the collider's. */
  private wheelSurfaceMaterial(wheel: VehicleWheelState): PhysicalMaterialDef | null {
    if (wheel.groundEntityId === null) return null;
    const sampler = this.terrainSurfaceSampler(wheel.groundEntityId);
    if (sampler) {
      const id = wheel.contactPoint ? sampler.dominantMaterialAt(wheel.contactPoint) : null;
      return resolvePhysicalMaterial(id ?? undefined);
    }
    return resolvePhysicalMaterial(this.physicsSubsystem.colliderPhysicalMaterialId(wheel.groundEntityId));
  }

  /** Shared legacy/World Terrain document loader; renderer adapter lives outside SceneApp. */
  private fetchLandscapeDocument(actor: LayoutLandscape): Promise<TerrainActorDocument> {
    return fetchTerrainActorDocument(actor.dataRef, this.runtimeServices.resolve(worldStreamingService) !== undefined, actor);
  }

  /**
   * Builds the Landscape terrain meshes (`layout.landscapes`) for Play. Collidable
   * landscapes also emit a hidden static trimesh entity so Play physics, character
   * movement and debug collision wires rebuild from the latest saved sidecar. A
   * multi-tile World Terrain emits one entity per tile and is placed by its
   * definition, not the actor transform.
   */
  private async buildRuntimeLandscapes(): Promise<void> {
    const landscapes = this.layout?.landscapes ?? [];
    this.riverWaterBuild += 1;
    this.riverFoamAborter.abort(); this.riverFoam.clear();
    this.lakes?.dispose();
    this.oceans?.dispose(); this.oceans = null;
    this.puddles?.dispose();
    this.terrainSurfaceSamplers.clear();
    for (const actor of landscapes) {
      const loaded = await this.fetchLandscapeDocument(actor);
      await this.buildRuntimeWorldTerrain(actor, loaded.document);
    }
    await this.buildRuntimeLandscapeSplineMeshes();
  }

  /** One multi-tile World Terrain: drawn from its tiles, one static heightfield collider per tile. */
  private async buildRuntimeWorldTerrain(actor: LayoutLandscape, document: WorldTerrainDocument): Promise<void> {
    const { def } = document;
    this.worldTerrainDocuments.set(actor.id, document);
    const surface = worldTerrainSurfaceSource(document);
    if (surface) this.terrainSurfaceSamplers.set(actor.id, new TerrainSurfaceSampler(surface));
    for (const issue of worldTerrainPlacementIssues(actor, def)) console.warn(`[terrain] ${actor.id}: ${issue}`);
    const resolved = resolveLandscape(actor);
    const layerTextures = await this.resolveRuntimeLandscapeLayerTextures(def.layers, worldTerrainExtent(def)[0]);
    const object = createWorldTerrainObject({
      ...resolved,
      terrainRef: actor.id,
      document,
      layerTextures,
      layerColors: Object.fromEntries(layerTextures.map((layer) => [layer.id, layer.color])),
    });
    this.landscapeObjects.push(object);
    this.scene.add(tagSceneSource(object, "landscape"));
    const streaming = this.runtimeServices.resolve(worldStreamingService);
    if (streaming) {
      streaming.add(actor.dataRef, document, { id: actor.id, ...resolved }, {
        changed: (key) => object.traverse((child) => terrainRendererOf(child)?.refreshTile(key)),
        addColliders: (entities) => {
          this.physicsSubsystem.addEntities(entities);
          for (const entity of entities) {
            this.landscapeColliderObjects.set(entity.id, object);
            this.addColliderDebugWire(entity);
          }
        },
        removeColliders: (ids) => {
          this.physicsSubsystem.removeEntities(ids);
          for (const id of ids) {
            this.landscapeColliderObjects.delete(id);
            const wire = this.colliderDebugWires.get(id);
            if (!wire) continue;
            this.scene.remove(wire);
            wire.geometry.dispose();
            (wire.material as LineBasicMaterial).dispose();
            this.colliderDebugWires.delete(id);
          }
        },
      });
      return;
    }
    for (const entity of worldTerrainColliderEntities({ id: actor.id, ...resolved }, document)) {
      this.landscapeColliderEntities.push(entity);
      this.landscapeColliderObjects.set(entity.id, object);
      this.addColliderDebugWire(entity);
    }
  }

  /**
   * Builds the visible water ribbons (`layout.riverWaters`) for Play, from the
   * same resolver and geometry the editor viewport uses — a river must not look
   * one way while authoring and another in the game.
   *
   * Presentation only: a water body owns no collision and no navigation, so this
   * never touches the physics scene document. Bodies that share a plane and a
   * reflection group also share one planar-reflection render.
   */
  private async buildRuntimeOcean(): Promise<void> {
    if (!this.layout?.oceanWaters?.length && !this.oceans) return;
    this.oceans ??= new OceanWaterController({ scene: this.scene, renderer: this.renderer,
      camera: () => this.camera,
      reflections: this.waterReflections, reflectionQuality: lakeQuality(this.qualitySettings).reflectionQuality,
      causticsAllowed: lakeQuality(this.qualitySettings).causticsAllowed,
      environmentProbes: () => this.eligibleProbeBakes(),
      document: id => this.worldTerrainDocuments.get(id),
      rivers: () => this.layout?.riverWaters ?? [],
      load: async (id, key, signal) => {
        const actor = this.layout?.landscapes?.find(a => a.id === id), document = this.worldTerrainDocuments.get(id);
        if (!actor || !document) throw new Error("Missing Ocean terrain");
        const response = await fetch(projectFileUrl(terrainTilePath(actor.dataRef, key)), { ...(signal ? { signal } : {}), cache: "no-cache" });
        if (!response.ok) throw new Error(`Ocean tile ${key}: HTTP ${response.status}`);
        return validateTerrainTile(document.def, key, new Uint8Array(await response.arrayBuffer()));
      },
    });
    await this.oceans.rebuild(this.layout?.oceanWaters ?? []);
    for (const [id, result] of this.oceans.results) if (result.status === "error") console.warn(`[ocean-water] ${id}: ${result.message}`);
  }

  private async buildRuntimeLakes(): Promise<void> {
    const terrain = (id: string): WorldTerrainDocument | undefined => this.worldTerrainDocuments.get(id);
    this.lakes ??= new LakeWaterController({ scene: this.scene, editor: false, document: terrain, reflections: this.waterReflections,
      quality: lakeQuality(this.qualitySettings),
      vehicles: this.runtimeServices.resolve(vehicleHostService),
      rivers: () => this.riverWaterObjects,
      load: async (id, key, signal) => {
        const actor = this.layout?.landscapes?.find((a) => a.id === id), document = terrain(id);
        if (!actor || !document) throw new Error("Missing Lake terrain");
        const response = await fetch(projectFileUrl(terrainTilePath(actor.dataRef, key)), { ...(signal ? { signal } : {}), cache: "no-cache" });
        if (!response.ok) throw new Error(`Lake tile ${key}: HTTP ${response.status}`);
        return validateTerrainTile(document.def, key, new Uint8Array(await response.arrayBuffer()));
      }, normal: (id) => this.loadRuntimeRiverWaterTexture(id, "normal"),
    });
    this.puddles ??= new PuddleWaterController({ scene: this.scene, document: terrain, reflections: this.puddleReflections,
      normal: () => this.loadRuntimeRiverWaterTexture(PUDDLE_WIND_NORMAL, "normal"),
      vehicles: this.runtimeServices.resolve(vehicleHostService), terrainForGround: landscapeColliderActorId,
      rippleLimit: () => lakeQuality(this.qualitySettings).maxRipples,
      load: async (id, key, signal) => {
        const actor = this.layout?.landscapes?.find(a => a.id === id), document = terrain(id);
        if (!actor || !document) throw new Error("Missing Puddle terrain");
        const response = await fetch(projectFileUrl(terrainTilePath(actor.dataRef, key)), { ...(signal ? { signal } : {}), cache: "no-cache" });
        if (!response.ok) throw new Error(`Puddle tile ${key}: HTTP ${response.status}`);
        return validateTerrainTile(document.def, key, new Uint8Array(await response.arrayBuffer()));
      },
    });
    await this.buildRuntimeOcean();
    await this.puddles.rebuild(this.layout?.puddleWaters ?? []);
    for (const [id, result] of this.puddles.results) if (result.status !== "ready") console.warn(`[puddle-water] ${id}: ${result.message}`);
    await this.lakes.rebuild(this.layout?.waterBodies ?? []);
    for (const [id, result] of this.lakes.results) if (result.status !== "ready") console.warn(`[lake-water] ${id}: ${result.message}`);
  }

  private async buildRuntimeRiverWaters(): Promise<void> {
    await this.buildRuntimeLakes();
    const build = ++this.riverWaterBuild;
    this.riverFoamAborter.abort();this.riverFoamAborter=new AbortController();
    const foamSignal=this.riverFoamAborter.signal;
    for (const object of this.riverWaterObjects) {
      this.scene.remove(object);
      disposeRiverWaterObject(object);
    }
    this.riverWaterObjects = [];

    const waters = this.layout?.riverWaters ?? [];
    if (waters.length === 0) return;
    for (const actor of waters) {
      try {
        const resolved = resolveRiverWater(actor);
        const landscape = this.layout?.landscapes?.find((candidate) => candidate.id === resolved.landscapeRef);
        const document = landscape ? this.worldTerrainDocuments.get(landscape.id) : undefined;
        const spline = document?.def.splines?.find((candidate) => candidate.id === resolved.splineRef);
        if (!landscape || !document || !spline) {
          console.warn(
            `[river-water] Skipped ${resolved.id}: missing Landscape/spline ${resolved.landscapeRef}/${resolved.splineRef}.`,
          );
          continue;
        }
        const source = await prepareTerrainRiverWaterSource(document, resolved, async (key) => {
          const path = terrainTilePath(landscape.dataRef, key);
          const response = await fetch(projectFileUrl(path), { cache: "no-cache" });
          if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
          return validateTerrainTile(document.def, key, new Uint8Array(await response.arrayBuffer()));
        });
        const normalMap = await this.loadRuntimeRiverWaterTexture(resolved.normalTexture, "normal");
        const foamNoiseMap = await this.loadRuntimeRiverWaterTexture("perlin-noise", "foam noise");
        if (build !== this.riverWaterBuild) return;
        const loadBakedFoam = async () => {
          let bakedFoam;
          if(resolved.geometryFoam?.enabled&&resolved.geometryFoam.bake) {
            try {
              const data=await this.riverFoam.read(resolved.geometryFoam.bake.manifest,foamSignal);
              if (!this.qualitySettings.lakeFoamAllowed) { this.riverFoam.clearLoaded(); return; }
              if(data.metadata.fingerprint!==resolved.geometryFoam.bake.fingerprint)throw new Error("River foam fingerprint mismatch");
              const used=[...this.riverWaterObjects,...(this.lakes?.objects.values()??[])].reduce((n,o)=>n+(o.material.uniforms.geometryFoamMask?.value?.image?.data?.byteLength??0),0);
              const {nx,nz}=data.metadata,tw=Math.min(1024,nx),th=Math.min(1024,nz);
              if(used+tw*th*Math.ceil(nx/tw)*Math.ceil(nz/th)>32*1024**2)throw new Error("over-budget: combined water geometry foam exceeds 32 MiB");
              bakedFoam=data;
            }catch(error){if(foamSignal.aborted)return;console.warn("[river-foam]",resolved.id,error);}
          }
          return bakedFoam;
        };
        const bakedFoam = this.qualitySettings.lakeFoamAllowed && resolved.foamOpacity > 0 ? await loadBakedFoam() : undefined;
        if(build!==this.riverWaterBuild)return;
        const object = createRiverWaterObject(
          {
            ...resolved,
            ...source,
            foamNoiseMap, loadBakedFoam, reflections: this.waterReflections, quality: lakeQuality(this.qualitySettings),
            refractionAllowed: this.qualitySettings.lakeReflectionQuality !== "off",
            ...(bakedFoam?{bakedFoam}:{}),
            environmentProbes: () => this.eligibleProbeBakes(),
          },
          normalMap,
        );
        object.raycast = () => {};
        void object.applyQuality(lakeQuality(this.qualitySettings));
        this.scene.add(tagSceneSource(object, "river-water"));
        this.riverWaterObjects.push(object);
      } catch (error) {
        if (build !== this.riverWaterBuild) return;
        console.warn(`[river-water] Failed ${actor.id}:`, error);
      }
    }
  }

  /** Loads a repeatable manifest texture shared by the water materials. */
  private async loadRuntimeRiverWaterTexture(id: string, purpose: string): Promise<Texture | null> {
    const cached = this.riverWaterTextures.get(id);
    if (cached) return cached;
    const manifest = this.assetManifest;
    const record = manifest ? assetRecordById(manifest, id) : null;
    if (!record || assetType(record) !== "texture") {
      console.warn(`[river-water] ${purpose} texture is not a manifest texture: ${id}.`);
      return null;
    }
    try {
      const texture = await this.textureLoader.loadAsync(projectFileUrl(assetPath(record)));
      texture.wrapS = texture.wrapT = RepeatWrapping;
      this.riverWaterTextures.set(id, texture);
      return texture;
    } catch (error) {
      console.warn(`[river-water] Failed to load ${purpose} texture: ${id}.`, error);
      return null;
    }
  }

  /**
   * Loads the default material slots (`*.materials.json`) and their materials for
   * assets that are not in `layout.instances`, which `loadSceneMaterials` covers.
   * Spline meshes and foliage types use models directly; one whose look comes from
   * a slot assignment (an asphalt road, a tree whose GLB carries plain-white
   * materials) would otherwise render untextured.
   */
  private async loadDefaultMaterialSlots(assetIds: Iterable<string>): Promise<void> {
    const manifest = this.assetManifest ?? (this.assetLoader ? await this.assetLoader.loadManifest() : null);
    if (!manifest) return;
    await Promise.all(
      [...assetIds].map(async (assetId) => {
        if (this.assetMaterialSlots.has(assetId)) return;
        const asset = manifest.assets.find((entry) => entry.id === assetId);
        if (!asset) return;
        const slots = await loadAssetMaterialSlots(assetPath(asset));
        if (!hasAssignedMaterialSlots(slots)) return;
        this.assetMaterialSlots.set(assetId, slots);
        await Promise.all(
          assignedMaterialSlotIds(slots).map((id) => this.ensureMaterialLoaded(id).catch(() => undefined)),
        );
      }),
    );
  }

  /**
   * Loads the level foliage sidecar + its referenced Foliage Types, ensures their
   * static-mesh assets are resident, and builds the InstancedMesh batches for Play.
   * Foliage is decorative-only in Faz 1 (no collision emitted), so this runs purely
   * for the visual and never touches the physics scene document.
   */
  private async buildRuntimeFoliage(): Promise<void> {
    if (!this.activeLevelPath) return;
    const levelPath = this.activeLevelPath;
    // A partitioned level streams its painted cells; otherwise (or with a stale
    // index after partition was switched off) every listed cell is merged now.
    const sidecar = await loadFoliageSidecar(levelPath);
    const partition = this.layout?.worldSettings?.partition;
    const streamCells = Boolean(partition?.enabled && sidecar?.foliageCells);
    const data = streamCells ? sidecar! : await loadFoliageData(levelPath);
    if (data.groups.length === 0 && (data.landscapeRules?.length ?? 0) === 0) return;
    const manifest =
      this.assetManifest ?? (this.assetLoader ? await this.assetLoader.loadManifest() : null);
    if (!manifest) return;
    const types = await loadFoliageTypesForData(data, manifest);
    if (types.size === 0) return;
    const meshIds = new Set<string>();
    for (const type of types.values()) if (type.meshAssetId) meshIds.add(type.meshAssetId);
    this.pinModels([...meshIds].filter((assetId) => this.models.has(assetId)));
    const missingModels = [...meshIds].filter((assetId) => !this.models.has(assetId));
    if (missingModels.length > 0 && this.assetLoader) {
      this.storeModels(await this.assetLoader.loadModels(missingModels));
    }
    await this.loadDefaultMaterialSlots(meshIds);
    const binding = new FoliageRenderBinding({ windSwayUniforms: this.windSwayUniforms });
    this.scene.add(tagSceneSource(binding.root, "foliage"));
    const ringRules: ProceduralFoliageRuleSource[] = [];
    for (const rule of data.landscapeRules ?? []) {
      const actor = (this.layout?.landscapes ?? []).find((entry) => entry.id === rule.landscapeId);
      const type = types.get(rule.foliageTypeId);
      if (!actor || !type) continue;
      const terrain = this.proceduralFoliageTerrain(actor);
      if (terrain) ringRules.push({ rule, type, terrain });
    }
    const renderData: LayoutFoliageData = { schema: 1, type: "foliage", groups: [...data.groups] };
    const resolver = {
      getType: (id: string) => types.get(id) ?? null,
      getModel: (assetId: string) => this.models.get(assetId) ?? null,
      applyMaterialSlots: (assetId: string, group: Group) => {
        const slots = this.assetMaterialSlots.get(assetId);
        if (slots) applyMaterialSlotOverrides(group, slots, (materialId) => this.materialCache.get(materialId));
      },
    };
    binding.rebuild(renderData, resolver);
    this.foliageBinding = binding;
    if (ringRules.length > 0) {
      this.foliageCellGenerator = createFoliageCellGenerator();
      this.foliageImpostors = new FoliageImpostorCache(this.renderer, resolver);
      this.proceduralFoliageRing = new ProceduralFoliageRing({
        rules: ringRules, binding, resolver, generator: this.foliageCellGenerator, impostors: this.foliageImpostors, debug: this.debug,
        farTint: (terrainId, tint) => {
          const index = (this.layout?.landscapes ?? []).findIndex((actor) => actor.id === terrainId);
          const object = index >= 0 ? this.landscapeObjects[index] : undefined;
          if (object) setWorldTerrainFarTint(object, tint);
        },
      });
    }
    if (streamCells) {
      const grid = normalizeWorldPartitionSettings(partition).grids.foliage;
      this.foliageCellStreaming = new FoliageCellStreaming({
        index: data,
        // Foliage is visual: its range follows the view distance, unlike gameplay cells.
        grid: { cellSize: grid.cellSize, loadRange: grid.loadRange * (this.qualityExtensions.viewDistanceMultiplier ?? 1) },
        binding,
        resolver,
        fetchCell: (key) => fetchFoliageCell(levelPath, key),
        debug: this.debug,
      });
    }
  }

  /** The terrain a Landscape foliage rule grows on: the World Terrain document the renderer draws (its live tiles). */
  private proceduralFoliageTerrain(actor: LayoutLandscape): ProceduralFoliageTerrain | null {
    const document = this.worldTerrainDocuments.get(actor.id);
    if (document) {
      const { def } = document;
      return {
        id: actor.id,
        def: { tileQuads: def.tileQuads, spacing: def.spacing, tilesX: def.tilesX, tilesZ: def.tilesZ,
          origin: [...def.origin], layers: def.layers.map((layer) => ({ id: layer.id })) },
        tiles: { tile: (x, z) => document.tiles.get(tileKey(x, z)) },
        existingTiles: new Set(def.tiles.map((tile) => tile.key)),
        global: document.globalAttributes ?? null,
      };
    }
    return null;
  }

  /** Loads spline mesh assets (Faz 6) and parents their instanced groups under each landscape. */
  private async buildRuntimeLandscapeSplineMeshes(): Promise<void> {
    const sources = await Promise.all((this.layout?.landscapes ?? []).map(async (actor, index) => {
      const document = this.worldTerrainDocuments.get(actor.id);
      const data = document ? await prepareTerrainSplineMeshSource(document, async (key) => {
        const path = terrainTilePath(actor.dataRef, key);
        const response = await fetch(projectFileUrl(path));
        if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
        return validateTerrainTile(document.def, key, new Uint8Array(await response.arrayBuffer()));
      }) : undefined;
      return { actor, object: this.landscapeObjects[index], data };
    }));
    const splineAssetIds = new Set<string>();
    for (const { data } of sources) {
      if (!data) continue;
      for (const assetId of landscapeSplineMeshAssetIds(data)) splineAssetIds.add(assetId);
    }
    if (splineAssetIds.size === 0) return;
    this.pinModels([...splineAssetIds].filter((assetId) => this.models.has(assetId)));
    const missingModels = [...splineAssetIds].filter((assetId) => !this.models.has(assetId));
    if (missingModels.length > 0 && this.assetLoader) {
      this.storeModels(await this.assetLoader.loadModels(missingModels));
    }
    await this.loadDefaultMaterialSlots(splineAssetIds);
    const manifest = this.assetManifest ?? (this.assetLoader ? await this.assetLoader.loadManifest() : null);
    for (const { actor, data, object } of sources) {
      if (!object || !data) continue;
      const built = buildLandscapeSplineMeshGroup({
        data,
        models: this.models,
        castShadow: this.staticObjectsCastShadow(),
        receiveShadow: this.staticObjectsReceiveShadow(),
        applyMaterialSlots: (assetId, assetGroup) => {
          const slots = this.resolveAssetMaterialSlots(assetId);
          if (slots) {
            applyMaterialSlotOverrides(assetGroup, slots, (materialId) => this.materialCache.get(materialId));
          }
        },
      });
      if (!built) continue;
      object.add(built.group);
      const colliderEntity = this.landscapeSplineColliderEntity(actor, built.group, manifest);
      if (!colliderEntity || this.streamLandscapeSplineCollider(colliderEntity)) continue;
      this.landscapeColliderEntities.push(colliderEntity);
      this.addColliderDebugWire(colliderEntity);
    }
  }

  /**
   * On a partitioned level, splits a World Terrain's road collision into one
   * trimesh per cell (each triangle under its centroid's cell) that the cell
   * adds and removes with its statics. False leaves `entity` to the eager path:
   * no partition, or a rotated frame the world grid cannot index.
   */
  private streamLandscapeSplineCollider(entity: Entity): boolean {
    const grid = this.partitionGrid;
    const partition = this.runtimeServices.resolve(worldPartitionService);
    const transform = readTransformComponent(entity);
    const collider = readColliderComponent(entity);
    const trimesh = collider?.primitives?.[0];
    if (!grid || !partition || !transform || !collider || trimesh?.shape !== "trimesh" || !trimesh.vertices || !trimesh.indices) return false;
    if (transform.rotation.some((angle) => angle !== 0)) return false;
    const parts = trimeshCellParts({ vertices: trimesh.vertices, indices: trimesh.indices }, transform.position, grid);
    for (const [cell, part] of parts) {
      const cellCollider: ColliderComponent = {
        ...collider,
        size: part.size,
        center: part.center,
        primitives: [{ shape: "trimesh", ...part }],
      };
      const cellEntity: Entity = {
        id: `${entity.id}:${cell}`,
        name: `${entity.name ?? entity.id} ${cell}`,
        components: { ...entity.components, [COLLIDER_COMPONENT]: cellCollider as unknown as EntityComponentData },
      };
      this.partitionSplineCells.add(cell);
      this.partitionSplineEntities.set(cell, [...this.partitionSplineEntities.get(cell) ?? [], cellEntity]);
      // A cell already built takes it with its next queued statics.
      this.liveStaticCells.get(cell)?.pending.push(cellEntity);
    }
    partition.addOccupiedCells(parts.keys());
    return true;
  }

  /**
   * One static trimesh body for a collidable landscape's road/spline meshes, in
   * the landscape collider's frame. Assets whose manifest turns `runtime.collision`
   * off stay render-only.
   */
  private landscapeSplineColliderEntity(
    actor: LayoutLandscape,
    group: Group,
    manifest: AssetManifest | null,
  ): Entity | null {
    const item = resolveLandscape(actor);
    if (!item.collision) return null;
    const primitive = landscapeSplineMeshColliderPrimitive(group, (assetId) =>
      manifest?.assets.find((entry) => entry.id === assetId)?.runtime.collision !== false);
    if (!primitive) return null;
    const collider: ColliderComponent = {
      shape: "box",
      size: primitive.size,
      center: primitive.center,
      isStatic: true,
      isSensor: false,
      navigationRole: "walkable",
      primitives: [{ shape: "trimesh", ...primitive }],
    };
    return {
      id: `landscape-splines:${actor.id}`,
      name: `${item.name} Spline Mesh Collider`,
      components: {
        [TRANSFORM_COMPONENT]: {
          position: this.worldTerrainDocuments.has(actor.id)
            ? worldTerrainActorPosition(this.worldTerrainDocuments.get(actor.id)!.def) : [...actor.position] as Vec3,
          rotation: this.worldTerrainDocuments.has(actor.id) ? [0, 0, 0] : readRotation(actor),
          scale: [1, 1, 1],
        },
        [COLLIDER_COMPONENT]: collider as unknown as EntityComponentData,
      },
    };
  }

  /**
   * Loads per-asset default material slots (`*.materials.json`) and every material
   * a placement references, caching them before instances build. Individual load
   * failures are swallowed so one bad material can't abort scene construction.
   */
  private async loadSceneMaterials(): Promise<void> {
    if (!this.assetLoader || !this.layout) return;
    const manifest = await this.assetLoader.loadManifest();
    this.assetManifest = manifest;
    const assetIds = sceneModelAssetIds(this.layout);
    await Promise.all(
      assetIds.map(async (assetId) => {
        const asset = manifest.assets.find((entry) => entry.id === assetId);
        if (!asset) return;
        const slots = await loadAssetMaterialSlots(assetPath(asset));
        if (hasAssignedMaterialSlots(slots)) this.assetMaterialSlots.set(assetId, slots);
      }),
    );
    const materialIds = new Set<string>();
    for (const instance of this.layout.instances) {
      const defaultSlots = this.resolveAssetMaterialSlots(instance.assetId);
      for (const id of assignedMaterialSlotIds(defaultSlots)) materialIds.add(id);
      for (const placement of instance.placements) {
        if (placement.materialSlot) materialIds.add(placement.materialSlot);
      }
    }
    for (const surface of this.layout.reflectiveSurfaces ?? []) {
      if (surface.material) materialIds.add(surface.material);
    }
    await Promise.all(
      [...materialIds].map((id) => this.ensureMaterialLoaded(id).catch(() => undefined)),
    );
  }

  /** Loads + caches a material override asset by id (deduped; never rejects callers via the cache). */
  private ensureMaterialLoaded(materialId: string): Promise<Material | undefined> {
    const cached = this.materialCache.get(materialId);
    if (cached) return Promise.resolve(cached);
    const pending = this.materialLoads.get(materialId);
    if (pending) return pending;
    const manifest = this.assetManifest;
    if (!manifest) return Promise.resolve(undefined);
    const load = loadForgeMaterial(manifest, materialId, this.textureLoader, {
      maxAnisotropy: this.renderer.capabilities.getMaxAnisotropy(),
    })
      .then((material) => {
        this.materialCache.set(materialId, material);
        this.materialLoads.delete(materialId);
        return material;
      })
      .catch((error) => {
        this.materialLoads.delete(materialId);
        console.warn(
          "[runtime] material load failed:",
          error instanceof Error ? error.message : String(error),
        );
        throw error;
      });
    this.materialLoads.set(materialId, load);
    return load;
  }

  private syncInstanceTransform(
    assetId: string,
    placementIndex: number,
    transform: TransformComponent,
  ): void {
    // A collected collectible stays hidden: keep its slot collapsed instead of
    // re-writing the authored transform (which would make the pickup reappear).
    if (this.collectedInstances.has(overrideObjectKey(assetId, placementIndex))) {
      this.collapseInstance(assetId, placementIndex);
      return;
    }
    const transformMatrix = composeTransformMatrix(
      transform.position,
      transform.rotation,
      transform.scale,
    );
    // Overridden placements render as a separate clone, not the instanced slot
    // (which stays hidden). Move that clone instead, or the base mesh would
    // reappear and the override would stay frozen at its authored pose.
    const overrideObject = this.instanceOverrideObjects.get(
      overrideObjectKey(assetId, placementIndex),
    );
    if (overrideObject) {
      overrideObject.matrix.copy(transformMatrix);
      overrideObject.matrixWorldNeedsUpdate = true;
      return;
    }
    const target = this.instanceSlots.get(overrideObjectKey(assetId, placementIndex));
    if (!target) return;
    for (const mesh of target.meshes) {
      const sourceMatrix =
        mesh.userData.sourceMatrix instanceof Matrix4
          ? mesh.userData.sourceMatrix
          : new Matrix4();
      mesh.setMatrixAt(target.slot, transformMatrix.clone().multiply(sourceMatrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }

  private addCharacter(gltf: GLTF | undefined, placement: LayoutCharacter): void {
    if (!gltf) return;
    const index = this.characterObjects.length;
    const character = buildSceneCharacterObject(gltf, placement, index);
    character.userData.characterIndex = index;
    this.scene.add(tagSceneSource(character, "character"));
    this.characterObjects.push(character);
    // Offer the character to the active Game Mode; possession + animation are the
    // mode's responsibility (the default camera mode possesses nothing). The
    // single authored clip is attached for unpossessed characters in startGameMode.
    this.characterRefs.push({
      index,
      entityId: characterEntityId(index),
      object: character,
      gltf,
      placement,
    });
  }

  private addLight(actor: LayoutLightActor): void {
    const index = this.lightObjects.length;
    // Runtime lights illuminate but show no editor gizmo (icon billboard +
    // reach wireframe) — those are authoring-only helpers.
    const record = buildSceneLightObject(actor, index, { gizmo: false });
    tagSceneLightRecordIndex(record, index);
    this.scene.add(tagSceneSource(record.root, "light"));
    if (record.target) this.scene.add(record.target);
    this.lightObjects.push(record);
    if (isSceneSunLight(actor, this.sun)) {
      this.sun = record.light as DirectionalLight;
      this.sunCascadedShadows = actor.cascadedShadows === true;
    }
  }

  private ensureDefaultLights(): void {
    ensureDefaultSceneLights(this.layout);
  }

  private fitSunShadowToScene(): void {
    // Far view mode re-centres the sun shadow on the camera every frame instead.
    if (this.farViewMode) return;
    fitDirectionalShadowToBounds(
      this.sun,
      this.getRoomBounds(),
      this.qualitySettings.shadowDistanceScale,
    );
  }

  /**
   * Applies the active profile's shadow knobs (Faz 2): the master toggle
   * (`renderer.shadowMap.enabled`), the shadow-map resolution on every
   * shadow-casting light (disposing the old map so three rebuilds it at the new
   * size), and the coverage scale via {@link fitSunShadowToScene}. On Ultra
   * (enabled, 2048, scale 1) this is a no-op, so default runtime shadows are
   * unchanged.
   */
  private applyRuntimeShadowQuality(): void {
    const quality = this.qualitySettings;
    if (this.renderer.shadowMap.enabled !== quality.shadowsEnabled) {
      this.renderer.shadowMap.enabled = quality.shadowsEnabled;
      // three does not relink programs on this toggle: without it every lit draw
      // fails with a shadow sampler mismatch and the lit scene (terrain included)
      // vanishes while the sky still draws — e.g. when adaptive quality drops to Low.
      invalidateMaterialsForShadowToggle(this.scene);
    }
    for (const record of this.lightObjects) {
      const light = record.light;
      if (!light.castShadow) continue;
      if (light.shadow.mapSize.width !== quality.shadowMapSize) {
        light.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
        // Drop the cached render target so three regenerates it at the new size
        // (a parked pooled light's frozen shadow included).
        light.shadow.map?.dispose();
        light.shadow.map = null;
        light.shadow.needsUpdate = true;
      }
    }
    this.fitSunShadowToScene();
  }

  private getRoomBounds(): Box3 | null {
    return computeSceneRoomBounds(this.layout, this.localBounds);
  }

  private applyBackgroundAndAmbient(): void {
    this.ambientLight = applySceneBackgroundAndAmbient({
      scene: this.scene,
      ambientLight: this.ambientLight,
      settings: resolveSceneWorldSettings(this.layout),
    });
  }

  /**
   * The sun's shadow each frame. A sun with **Cascaded Shadows** on (Faz 7c2,
   * like Unreal's directional light CSM) casts through 2+ camera-fitted
   * cascades — count, map size and `200 m × shadowDistanceScale` distance from
   * the quality profile — fading out over the last 15 %, in any level. Without
   * it, far view mode (Faz 7c1) re-centres the sun's own frustum ahead of the
   * camera (`FOLLOW_SHADOW_HALF_EXTENT × shadowDistanceScale`, texel-snapped),
   * and every other level keeps the bounds fit ({@link fitSunShadowToScene}).
   */
  /** The lights whose shadow maps are drawn this frame: the cascades, else the sun. */
  private terrainShadowLights(): readonly DirectionalLight[] {
    if (!this.renderer.shadowMap.enabled) return [];
    if (this.sunCascades?.isActive) return this.sunCascades.cascadeLights;
    return this.sun?.castShadow ? [this.sun] : [];
  }

  private updateFollowShadow(): void {
    const sun = this.sun;
    if (!sun?.castShadow || !this.renderer.shadowMap.enabled) {
      this.sunCascades?.deactivate();
      return;
    }
    const quality = this.qualitySettings;
    const cascades = this.sunCascadedShadows
      ? affordableSunCascades(quality.shadowCascades, this.renderer.capabilities.maxTextures, landscapeLitFragmentSamplers(this.landscapeObjects))
      : 0;
    if (this.sunCascadedShadows && cascades < quality.shadowCascades && !this.warnedSunCascadeBudget) {
      this.warnedSunCascadeBudget = true;
      const maxTextures = this.renderer.capabilities.maxTextures;
      console.warn(cascades >= 2
        ? `[shadows] Cascaded Shadows: ${cascades} of ${quality.shadowCascades} cascades fit this GPU's ${maxTextures} texture units next to the terrain shader`
        : `[shadows] Cascaded Shadows off: the terrain shader leaves no room for cascades in this GPU's ${maxTextures} texture units; the sun keeps one shadow map`);
    }
    if (cascades >= 2) {
      this.sunCascades ??= new SunCascadeShadow(this.scene);
      const fitted = this.sunCascades.update({
        sun,
        camera: this.camera,
        count: cascades,
        stagger: quality.shadowCascadeStagger,
        mapSize: quality.shadowMapSize,
        distance: sunCascadeDistance(quality.shadowDistanceScale),
      });
      if (fitted) return;
    } else {
      this.sunCascades?.deactivate();
    }
    if (!this.farViewMode) return;
    this.camera.getWorldDirection(this.followShadowForward);
    updateSunFollowShadow(sun, this.camera.position, this.followShadowForward, {
      halfExtent: FOLLOW_SHADOW_HALF_EXTENT * this.qualitySettings.shadowDistanceScale,
    });
  }

  /**
   * Renders the World Environment (time of day, weather) over the authored
   * environment: the shared binding overrides the Sun's three light, ambient,
   * sky, fog and clouds; a moved sun refits the bounds-fitted shadow.
   */
  private updateWorldEnvironment(): void {
    const result = this.environment.applyWorldEnvironment(this.layout, {
      state: this.worldEnvironmentState(),
      dynamicClock: this.runtimeServices.resolve(worldEnvironmentService)?.running ?? false,
      sun: this.sun,
      ambient: this.ambientLight,
    });
    if (result.sunMoved) this.fitSunShadowToScene();
  }

  /** Faz 6 sway: the level wind on simulation time, so a paused game holds the grass still. */
  private updateWindSway(): void {
    const resolved = resolveLevelWind(this.layout, this.worldEnvironmentState());
    const wind = this.gpuSweepSession.bypassWindSway ? { ...resolved, strength: 0 } : resolved;
    updateWindSwayUniforms(
      this.windSwayUniforms,
      wind,
      this.simulationClockMs / 1000,
      this.camera.position,
      this.qualitySettings.windSwayDistance,
    );
  }

  /** The live World Environment state from the Play clock; null (authored look) when its module is off. */
  private worldEnvironmentState(): WorldEnvironmentState | null {
    return this.runtimeServices.resolve(worldEnvironmentService)?.current() ?? null;
  }

  /** Applies global Post Process renderer properties after Sky tone mapping. */
  private applyRuntimePostProcess(): void {
    const actor = this.layout?.postProcess ?? null;
    // Gate authored post-process through the active quality profile before it
    // reaches the renderer: quality only turns effects OFF (Principle #2), so a
    // null (no authored actor) stays null — quality never enables anything.
    const authored = actor ? resolvePostProcess(actor) : null;
    const resolved = authored ? applyQualityToPostProcess(authored, this.qualitySettings) : null;
    applyPostProcessToneMapping(this.renderer, resolved);
    this.environment.applySkyPostProcessExposure(resolved, this.layout);
    if (!hasPostProcessEffectPasses(resolved) && !this.farViewMode && !this.layout?.waterBodies?.some(lake => !lake.hidden && resolveLakeUnderwater(lake).enabled)) {
      this.postProcessPipeline?.dispose();
      this.postProcessPipeline = null;
      return;
    }
    if (this.postProcessPipeline && this.postProcessPipeline.floatDepth !== this.farViewMode) {
      this.postProcessPipeline.dispose();
      this.postProcessPipeline = null;
    }
    this.postProcessPipeline ??= new PostProcessPipeline({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      width: window.innerWidth,
      height: window.innerHeight,
      floatDepth: this.farViewMode,
    });
    this.postProcessPipeline.setUnderwaterQuality(this.qualitySettings, resolved?.dof.enabled ?? false);
    this.postProcessPipeline.setEffectPasses(
      createPostProcessEffectPasses(resolved, {
        scene: this.scene,
        camera: this.camera,
        width: window.innerWidth,
        height: window.innerHeight,
        bloomResolutionScale: this.qualitySettings.bloomResolutionScale,
      }),
    );
    this.postProcessPipeline.setAntialiasPass(
      createPostProcessAntialiasPass(resolved, {
        width: window.innerWidth,
        height: window.innerHeight,
      }),
    );
  }

  /** The scene's Sun light actor (preferred id, else the first directional light). */
  private sunLightActor(): LayoutLightActor | null {
    const lights = this.layout?.lights;
    if (!lights) return null;
    return (
      lights.find((light) => light.type === "directional" && light.id === DEFAULT_SCENE_SUN_ID) ??
      lights.find((light) => light.type === "directional") ??
      null
    );
  }

  private staticObjectsCastShadow(): boolean {
    return resolveSceneWorldSettings(this.layout).staticObjectsCastShadow;
  }

  private staticObjectsReceiveShadow(): boolean {
    return resolveSceneWorldSettings(this.layout).staticObjectsReceiveShadow;
  }

  private handleResize = (): void => {
    const resetView = this.sceneShell.resize({
      width: window.innerWidth,
      height: window.innerHeight,
      viewTouched: this.cameraViewTouched,
    });
    if (resetView) this.cameraViewTouched = false;
    this.postProcessPipeline?.setSize(window.innerWidth, window.innerHeight);
  };

  /**
   * On regaining focus, rAF resumes after a long gap: discard the frame-time
   * windows and skip the next (catch-up) sample so a tab switch is not counted
   * as a spike (plan §3.1).
   */
  private handleVisibilityChange = (): void => {
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      this.frameMetrics.reset();
      this.skipFrameMetricSample = true;
    }
  };
}

function overrideObjectKey(assetId: string, placementIndex: number): string {
  return `${assetId}:${placementIndex}`;
}

/**
 * Disposes the geometry + materials of every mesh under a scene-owned object
 * (sky/cloud domes, synthetic `shape:` primitives). Only call on objects whose
 * resources are NOT shared through the loader cache — cloned/instanced cached
 * GLTFs must not be disposed here (their geometry is reused across levels).
 */
function disposeSceneMeshResources(root: Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      material?.dispose();
    }
  });
}

function colliderTrimeshWireGeometry(primitives: readonly ColliderPrimitive[] | undefined): BufferGeometry {
  const positions: number[] = [];
  if (!primitives) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    return geometry;
  }
  const pushEdge = (
    a: readonly [number, number, number] | undefined,
    b: readonly [number, number, number] | undefined,
  ): void => {
    if (!a || !b) return;
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  };
  for (const primitive of primitives) {
    if (primitive.shape === "heightfield" && primitive.heightfield) {
      const field = primitive.heightfield;
      forEachHeightfieldTriangle(field, 0, field.quadsX - 1, 0, field.quadsZ - 1, (a, b, c) => {
        pushEdge(a, b);
        pushEdge(b, c);
        pushEdge(c, a);
      });
      continue;
    }
    if (
      primitive.shape !== "trimesh" ||
      !primitive.vertices ||
      !primitive.indices ||
      primitive.vertices.length < 3 ||
      primitive.indices.length < 3
    ) {
      continue;
    }
    for (let index = 0; index + 2 < primitive.indices.length; index += 3) {
      const a = primitive.vertices[primitive.indices[index]!];
      const b = primitive.vertices[primitive.indices[index + 1]!];
      const c = primitive.vertices[primitive.indices[index + 2]!];
      pushEdge(a, b);
      pushEdge(b, c);
      pushEdge(c, a);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  return geometry;
}

/**
 * Line-segment wireframe for a collider's debug overlay, sized to its baked
 * world half-extents. A capsule gets a true capsule outline (rings + side
 * profiles, feet-to-head) matching the Actor Script editor preview; every other
 * shape gets its axis-aligned box edges.
 */
function colliderWireGeometry(
  shape: ColliderShape,
  halfExtents: readonly [number, number, number],
): BufferGeometry {
  if (shape === "capsule") return capsuleWireGeometry(halfExtents);
  return new EdgesGeometry(
    new BoxGeometry(
      Math.max(halfExtents[0] * 2, 1e-4),
      Math.max(halfExtents[1] * 2, 1e-4),
      Math.max(halfExtents[2] * 2, 1e-4),
    ),
  );
}

function capsuleWireGeometry(halfExtents: readonly [number, number, number]): BufferGeometry {
  const radius = Math.max(halfExtents[0], halfExtents[2], 1e-4);
  const halfHeight = Math.max(halfExtents[1], radius);
  const cylinderHalfHeight = Math.max(0, halfHeight - radius);
  const positions: number[] = [];
  pushCapsuleProfile(positions, "x", radius, cylinderHalfHeight);
  pushCapsuleProfile(positions, "z", radius, cylinderHalfHeight);
  pushCapsuleRing(positions, cylinderHalfHeight, radius);
  pushCapsuleRing(positions, -cylinderHalfHeight, radius);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  return geometry;
}

function pushCapsuleProfile(
  positions: number[],
  plane: "x" | "z",
  radius: number,
  cylinderHalfHeight: number,
): void {
  const arcSteps = 16;
  const sideSteps = 4;
  const points: Vector3[] = [];
  const point = (across: number, y: number): Vector3 =>
    plane === "x" ? new Vector3(across, y, 0) : new Vector3(0, y, across);
  for (let i = 0; i <= arcSteps; i += 1) {
    const t = (i / arcSteps) * Math.PI;
    points.push(point(radius * Math.cos(t), cylinderHalfHeight + radius * Math.sin(t)));
  }
  for (let i = 1; i < sideSteps; i += 1) {
    points.push(point(-radius, cylinderHalfHeight - (i / sideSteps) * (2 * cylinderHalfHeight)));
  }
  for (let i = 0; i <= arcSteps; i += 1) {
    const t = Math.PI + (i / arcSteps) * Math.PI;
    points.push(point(radius * Math.cos(t), -cylinderHalfHeight + radius * Math.sin(t)));
  }
  for (let i = 1; i < sideSteps; i += 1) {
    points.push(point(radius, -cylinderHalfHeight + (i / sideSteps) * (2 * cylinderHalfHeight)));
  }
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
}

function pushCapsuleRing(positions: number[], y: number, radius: number): void {
  const segments = 48;
  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    positions.push(
      Math.cos(a0) * radius, y, Math.sin(a0) * radius,
      Math.cos(a1) * radius, y, Math.sin(a1) * radius,
    );
  }
}

function parseCharacterEntityIndex(entityId: string): number | null {
  if (!entityId.startsWith("character:")) return null;
  const index = Number(entityId.slice("character:".length));
  return Number.isInteger(index) ? index : null;
}

/** Zero-scale matrix that collapses an InstancedMesh slot to a point (invisible). */
const COLLAPSED_INSTANCE_MATRIX = new Matrix4().makeScale(0, 0, 0);

/** Frees per-placement clone geometry while leaving cached GLTF geometry untouched. */
function disposeMeshPaintCloneGeometries(root: Object3D): void {
  root.traverse((child) => {
    if (!isRenderableMesh(child) || child.geometry.userData.forgeMeshPaintClone !== true) return;
    child.geometry.dispose();
  });
}

function parseInstanceEntityId(entityId: string): { assetId: string; placementIndex: number } | null {
  if (!entityId.startsWith("instance:")) return null;
  const separator = entityId.lastIndexOf(":");
  if (separator <= "instance:".length) return null;
  const index = Number(entityId.slice(separator + 1));
  if (!Number.isInteger(index) || index < 0) return null;
  return {
    assetId: decodeURIComponent(entityId.slice("instance:".length, separator)),
    placementIndex: index,
  };
}

function cloneTransform(transform: TransformComponent): TransformComponent {
  return {
    position: [...transform.position],
    rotation: [...transform.rotation],
    scale: [...transform.scale],
  };
}

/**
 * An already-stopped playback handle, returned when a script plays a sound in a
 * runtime that registers no audio capability. Every control on it is inert, so
 * the caller needs no null check.
 */
function silentAudioPlayback(clipId: string): AudioPlaybackHandle {
  return {
    clipId,
    stopped: true,
    volume: 0,
    pitch: 1,
    stop: () => undefined,
    setVolume: () => undefined,
    setPitch: () => undefined,
    setPosition: () => undefined,
    setPaused: () => undefined,
  };
}

/** Human-readable label for a quality level (settings-screen status text). */
function qualityLevelLabel(level: QualityLevel): string {
  return level.charAt(0).toUpperCase() + level.slice(1);
}

/** Narrows a level to a concrete (non-custom) profile for calibration stepping. */
function isConcreteQualityLevel(level: QualityLevel): level is ConcreteQualityLevel {
  return level !== "custom";
}

function createRuntimeUserSettingsStore(): UserSettingsStore | null {
  try {
    return new UserSettingsStore({ storage: createLocalStorageAdapter(window.localStorage) });
  } catch {
    return null;
  }
}
