"use client";

import { memo } from "react";

/** Authentic Indian FSSAI dietary signifier (emerald circle for Veg, amber/red triangle for Egg/Non-Veg). */
export const DietMark = memo(function DietMark({
  vegType,
  size = "sm",
}: {
  vegType: string;
  size?: "xs" | "sm";
}) {
  const px = size === "xs" ? 14 : 16;
  const innerDot = Math.round(px * 0.48);
  const triSize = Math.round(px * 0.56);

  if (vegType === "veg") {
    return (
      <span
        role="img"
        aria-label="Veg"
        title="Vegetarian"
        style={{ width: px, height: px }}
        className="inline-flex items-center justify-center shrink-0 rounded-[3px] border-[1.5px] border-emerald-700 bg-white"
      >
        <span
          style={{ width: innerDot, height: innerDot }}
          className="rounded-full bg-emerald-700"
        />
      </span>
    );
  }
  if (vegType === "egg") {
    return (
      <span
        role="img"
        aria-label="Contains Egg"
        title="Contains Egg"
        style={{ width: px, height: px }}
        className="inline-flex items-center justify-center shrink-0 rounded-[3px] border-[1.5px] border-amber-600 bg-white"
      >
        <svg
          width={triSize}
          height={triSize}
          viewBox="0 0 10 10"
          aria-hidden="true"
        >
          <polygon points="5,1 9,9 1,9" fill="#D97706" />
        </svg>
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label="Non-Veg"
      title="Non-Vegetarian"
      style={{ width: px, height: px }}
      className="inline-flex items-center justify-center shrink-0 rounded-[3px] border-[1.5px] border-red-600 bg-white"
    >
      <svg
        width={triSize}
        height={triSize}
        viewBox="0 0 10 10"
        aria-hidden="true"
      >
        <polygon points="5,1 9,9 1,9" fill="#DC2626" />
      </svg>
    </span>
  );
});
