"use client";

import { memo } from "react";

/** Bespoke Twiggy Genie culinary cloche brand mark (no generic sparkles). */
export const BrandMark = memo(function BrandMark({
  size = 34,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect width="36" height="36" rx="9" fill="#EA580C" />
      <path
        d="M18 10.5C12.75 10.5 8.5 14.55 8.5 19.5H27.5C27.5 14.55 23.25 10.5 18 10.5Z"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M16.2 8.5H19.8"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M7 23H29"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M12.5 26H23.5"
        stroke="#FED7AA"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
});
