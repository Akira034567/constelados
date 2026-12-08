import { useMeta } from "../../store/meta";
import type { Quality } from "../core/save";

export interface QualityProfile {
  dpr: [number, number];
  outlines: boolean;
  bloom: boolean;
  stars: number;
  antialias: boolean;
}

export const QUALITY: Record<Quality, QualityProfile> = {
  low: { dpr: [1, 1.25], outlines: false, bloom: false, stars: 600, antialias: false },
  medium: { dpr: [1, 2], outlines: true, bloom: false, stars: 1200, antialias: true },
  high: { dpr: [1, 2], outlines: true, bloom: true, stars: 2000, antialias: true },
};

export function useQuality(): QualityProfile {
  return QUALITY[useMeta((state) => state.save.settings.quality)];
}

export function useReducedMotion(): boolean {
  return useMeta((state) => state.save.settings.reducedMotion);
}
