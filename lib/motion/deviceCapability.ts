/** Motion decisions use transient browser signals only; nothing is stored or sent. */
export type MotionTier = "desktop" | "tablet" | "mobile";
export type DeviceCapability = {
  tier: MotionTier;
  prefersSmoothScroll: boolean;
  canHover: boolean;
  isCoarsePointer: boolean;
  allowParallax: boolean;
  allowPinning: boolean;
  allowHorizontalScrollStory: boolean;
  allowContinuousDecoration: boolean;
};

export type CapabilitySignals = {
  width?: number;
  canHover?: boolean;
  isCoarsePointer?: boolean;
  reducedMotion?: boolean;
  deviceMemory?: number;
  hardwareConcurrency?: number;
  saveData?: boolean;
  effectiveType?: string;
};

export function computeDeviceCapability(signals: CapabilitySignals): DeviceCapability {
  const tier: MotionTier = signals.width === undefined || signals.width < 768
    ? "mobile" : signals.width < 1024 ? "tablet" : "desktop";
  const constrained = signals.reducedMotion === true || signals.isCoarsePointer === true ||
    signals.saveData === true || /^(slow-2g|2g|3g)$/.test(signals.effectiveType ?? "") ||
    (signals.deviceMemory !== undefined && signals.deviceMemory > 0 && signals.deviceMemory <= 2) ||
    (signals.hardwareConcurrency !== undefined && signals.hardwareConcurrency > 0 && signals.hardwareConcurrency <= 2);
  const capable = !constrained && signals.canHover === true && signals.isCoarsePointer === false;
  const desktop = capable && tier === "desktop";
  const decorative = capable && tier !== "mobile";
  return {
    tier, canHover: signals.canHover === true, isCoarsePointer: signals.isCoarsePointer === true,
    prefersSmoothScroll: desktop, allowParallax: decorative, allowPinning: desktop,
    allowHorizontalScrollStory: desktop, allowContinuousDecoration: decorative,
  };
}

export const defaultCapability = computeDeviceCapability({});

type NetworkInformation = EventTarget & { saveData?: boolean; effectiveType?: string };
type NavigatorSignals = Navigator & { deviceMemory?: number; connection?: NetworkInformation };

export function getDeviceCapability(): DeviceCapability {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return defaultCapability;
  const nav = navigator as NavigatorSignals;
  return computeDeviceCapability({
    width: window.innerWidth,
    canHover: window.matchMedia("(hover: hover) and (pointer: fine)").matches,
    isCoarsePointer: window.matchMedia("(pointer: coarse)").matches,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    saveData: nav.connection?.saveData,
    effectiveType: nav.connection?.effectiveType,
  });
}
