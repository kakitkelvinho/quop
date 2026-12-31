// Data model for the Experiment Builder. See BUILDER.md at the repo root.
//
// Conventions (carried over from the original builder, kept deliberately):
//   * Real-world millimetre scale. The table plane is XZ, +Y is height.
//   * Surfaces trace light in 3D; saved Beam paths record intent and appearance
//     when a path disagrees with the trace (ADR 0002).
//   * Yaw snaps to ROTATION_STEP_DEG so mirrors land on sane bench angles.
//
// This module gathers the model from the modules it re-exports, so importers
// have one path. setup-brief.ts describes the setup file to an AI assistant
// from them; a new saved field won't typecheck there until the brief has a
// line for it. A component's optional fields have theirs in COMPONENT_FIELDS
// (component-specs.ts).

export {
  yawOf, withYaw, type ComponentType, type LensShape, STAGE_AXIS_OPTIONS, type StageAxis,
  type StageAxisSelection, stageAxes, toggleStageAxis, BLOCK_SYMBOLS, type BlockSymbol, SYMBOL_BLOCK_SIZE_MM,
  SCOPE_BLOCK_SIZE_MM, BLOCK_SYMBOL_LABELS, blockSize, laserLightColor, lightColorOf, nextLaserLightColor, type Vec3,
  type BuilderComponent, type Beam, type ConnectionKind, type Connection, type Corner, type Frame,
  type Group, GROUP_LIMIT, SCENE_VERSION, LABEL_SCALE_RANGE, type BuilderSceneData, type BuilderSceneFile,
  SLIDE_FONTS, type SlideFont, type Slide, type SlideLayout, type SlidePicture, type SlideText, type SlideView,
} from "./scene-model.ts";
export {
  DEFAULT_LIGHT_COLOR, LASER_LIGHT_COLORS, DEFAULT_MOUNT_COLOR, DEFAULT_FOCAL_LENGTH_MM,
  DEFAULT_DICHROIC_CUTOFF_NM, DEFAULT_DOUBLING_EFFICIENCY, DOUBLING_EFFICIENCY_RANGE, DEFAULT_DOUBLED_COLOR,
  DEFAULT_AOM_EFFICIENCY, DEFAULT_AOM_ORDER_ANGLE_DEG, AOM_EFFICIENCY_RANGE, AOM_ORDER_ANGLE_RANGE_DEG,
  DEFAULT_CAVITY_LENGTH_MM, DEFAULT_BLOCK_COLOR, DEFAULT_PERISCOPE_RISE_MM, PERISCOPE_RISE_RANGE_MM,
  PERISCOPE_MIN_RISE_MM, PERISCOPE_TURN_RANGE_DEG, BLOCK_SIZE_MM, GRID_SIZE_MM, FINE_GRID_MM, TABLE_GUARD_MM,
  ROTATION_STEP_DEG, FINE_ROTATION_STEP_DEG, wrapYaw, handleSweep, BEAM_HEIGHT_MM, MAX_HEIGHT_MM,
  DEFAULT_SAMPLE_COLOR, SAMPLE_OPACITY, SAMPLE_OPACITY_RANGE, FRAME_FILL_OPACITY, FRAME_FILL_OPACITY_RANGE,
  BEAM_WIDTH_MM, BEAM_WIDTH_RANGE_MM, BEAM_OPACITY_RANGE, INTERNAL_PATH_RANGE_MM, DEFAULT_BEAM_WAIST_MM,
  BEAM_WAIST_RANGE_MM, DEFAULT_BEAM_WAVELENGTH_NM, BEAM_WAVELENGTH_RANGE_NM, BEAM_M2_RANGE,
  BEAM_WAIST_OFFSET_RANGE_MM, LASER_POWER_RANGE_MW, FOCAL_LENGTH_RANGE_MM, CAVITY_LENGTH_RANGE_MM,
  DEFAULT_PARTICLE_COLOR, PARTICLE_RADIUS_MM, PARTICLE_RADIUS_RANGE_MM, DEFAULT_OBJECTIVE_COLOR,
  DEFAULT_LASER_LENGTH_MM, LASER_LENGTH_RANGE_MM, DEFAULT_OBJECTIVE_LENGTH_MM, OBJECTIVE_LENGTH_RANGE_MM,
  DEFAULT_PHOTODIODE_COLOR, DEFAULT_HOUSING_COLORS, BLOCK_SIZE_RANGE_MM, DELAY_MIN_PATH_MM,
  DELAY_MIN_PATH_RANGE_MM, DELAY_ARM_BASE_MM, DELAY_TRAVEL_MM, DELAY_TRAVEL_RANGE_MM, HOST_CAPTURE_MM, clamp,
  C_MM_PER_NS, BEAM_COLORS, FRAME_SIZE_RANGE_MM, DEFAULT_FRAME_SIZE_MM, FRAME_COLORS, snapToGrid,
  clampToTable, lengthToPicoseconds,
} from "./builder-constants.ts";
export {
  hasStage, type ComponentSpec, type KindField, COMPONENT_SPECS, kindsWhere, LIT_TYPES, HOST_TYPES,
  MOUNTED_TYPES, STAGED_TYPES, STAGE_MOUNTABLE_TYPES, MIRROR_LIKE, AIMED_DETECTORS, type PartCategory,
  PART_CATEGORIES, COMPONENT_LIBRARY, briefRange, briefCode, briefTypeList, COMPONENT_FIELDS, fieldValue,
  delaySetting, periscopeRiseMm, periscopeTurnDeg, delayRailMm, LABEL_MAX_LENGTH, labelText,
} from "./component-specs.ts";
export {
  heightRange, clampHeight, defaultHeight, newComponent, createComponentId, createBeamId, createFrameId,
  createConnectionId, componentById, delayArmMm, delayRailOffset, periscopeTopMirror, lightLeavesFrom,
  componentReferenceX, referencePoint, bodyCentre, componentTag, componentDisplayName, beamDisplayName,
  laserBeam, laserLengthMm, componentRadius, componentTop, findHost, settleHosts, settleStageMounts,
  setStageMount,
} from "./component-geometry.ts";
export {
  type PathEdit, appendStop, removeStop, moveStopTo, dropComponentFromBeams, type BeamListEdit, moveBeamTo,
  setBeamHidden, BEAM_LINE_SNAP_MM, snapToBeamLine, beamLineSnap,
} from "./beam-edits.ts";
export {
  bisectingYaw, facingYaw, periscopeFacingYaw, periscopeAimTurn, periscopeHeightGapMm, nextPeriscopeTurn,
  delayLineYaw, settleAngles,
} from "./aim-angles.ts";
export {
  DEFAULT_FIBER_INDEX, DEFAULT_VELOCITY_FACTOR, CONNECTION_LENGTH_RANGE_M, type ConnectionSpec,
  CONNECTION_KINDS, CONNECTION_KIND_IDS, connectionIndex, connectionDelayPs, switchConnectionKind,
  dropComponentFromConnections,
} from "./connection-kinds.ts";
export {
  type CornerBounds, cornerBounds, rectangleCorners, normaliseCorners, outlineProblem, isValidOutline,
  translateCorners, isRectangle, type FrameListEdit, moveFrameTo, setFrameHidden, frameDisplayName,
} from "./frame-outlines.ts";
export {
  kindSince, wasUpgraded, carryUpgrade, parseScene, parseLabelScale, parseBeamSize, serializeScene,
  EMPTY_SCENE, DEFAULT_SCENE,
} from "./scene-file.ts";
