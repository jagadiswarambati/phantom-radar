export {
  DEFAULT_SSR_POLICY,
  computeInteractionPolicy,
  isSlowEffectiveType,
  readInteractionPolicy,
  shouldIdlePreload,
  subscribeInteractionPolicy,
  type InteractionPolicy,
  type PolicyEnvInput,
} from "./policy";
export {
  loadOnIntent,
  pointToRectDistance,
  registerIntentTarget,
  shouldFireIntent,
  type RectLike,
} from "./intent";
export {
  useIntent,
  useInteractionPolicy,
  useWake,
  type UseIntentOptions,
} from "./hooks";
export {
  POINTER_WAKE_THRESHOLD_PX,
  SCROLL_WAKE_MIN_DELTA_PX,
  SCROLL_WAKE_MIN_ELAPSED_MS,
  WAKE_ATTR,
  attachWakeListeners,
  getWakeState,
  resetWakeForTests,
  shouldWakeFromPointer,
  shouldWakeFromScroll,
  subscribeWake,
  wake,
  type Point2D,
  type WakeState,
} from "./wake";
export {
  MAX_STAGGER_STEPS,
  REVEAL_ROOT_MARGIN,
  REVEAL_THRESHOLD,
  clampStaggerIndex,
  registerRevealTarget,
  shouldRevealNow,
} from "./reveal";
