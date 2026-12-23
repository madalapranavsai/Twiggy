"use client";

import { memo } from "react";

/** Authentic Indian FSSAI dietary mark (square outline + inner dot/triangle) */
export const DietMark = memo(function DietMark({
  vegType,
  size = "sm",
}: {
  vegType: string;
  size?: "xs" | "sm";
}) {
  const dim = size === "xs" ? "w-3 h-3" : "w-3.5 h-3.5";
  const dot = size === "xs" ? "w-1.5 h-1.5" : "w-2 h-2";

  if (vegType === "veg") {
    return (
      <span
        title="Vegetarian"
        className={`${dim} rounded-[3px] border-[1.5px] border-emerald-600 bg-white inline-flex items-center justify-center shrink-0`}
      >
        <span className={`${dot} rounded-full bg-emerald-600`} />
      </span>
    );
  }
  if (vegType === "egg") {
    return (
      <span
        title="Contains Egg"
        className={`${dim} rounded-[3px] border-[1.5px] border-amber-600 bg-white inline-flex items-center justify-center shrink-0`}
      >
        <span className={`${dot} rounded-full bg-amber-500`} />
      </span>
    );
  }
  return (
    <span
      title="Non-Vegetarian"
      className={`${dim} rounded-[3px] border-[1.5px] border-red-600 bg-white inline-flex items-center justify-center shrink-0`}
    >
      <span className={`${dot} rounded-full bg-red-600`} />
    </span>
  );
});
