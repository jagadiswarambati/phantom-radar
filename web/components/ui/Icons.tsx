import type { SVGProps } from "react";

export type IconName =
  | "today"
  | "analytics"
  | "impact"
  | "about"
  | "arch"
  | "sku"
  | "search"
  | "menu"
  | "close"
  | "chevronLeft"
  | "chevronRight"
  | "chevronDown"
  | "logout"
  | "sun"
  | "moon"
  | "store"
  | "calendar"
  | "keyboard"
  | "more"
  | "check"
  | "alert"
  | "eye"
  | "eyeOff"
  | "download"
  | "arrowRight"
  | "arrowLeft"
  | "arrowUpRight"
  | "shield"
  | "layers"
  | "barcode"
  | "refresh"
  | "floor"
  | "verify"
  | "hq"
  | "blindSpots"
  | "health"
  | "lab"
  | "admin"
  | "upload";

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

/**
 * Original single-stroke inline SVG icon set drawn in-repo for Phantom Radar.
 * Uniform 20x20 viewBox, strokeWidth 1.75, zero remote icon fonts or emoji.
 */
export function Icon({ name, size = 20, className = "", ...rest }: IconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
    className: `shrink-0 ${className}`,
    ...rest,
  };

  switch (name) {
    case "today":
      return (
        <svg {...common}>
          <rect x="4" y="3" width="12" height="14" rx="2" />
          <path d="M7.5 7.5h5M7.5 10.5h5M7.5 13.5h3.5" />
        </svg>
      );
    case "analytics":
      return (
        <svg {...common}>
          <path d="M3.5 16.5h13" />
          <rect x="4.5" y="10" width="2.5" height="6.5" rx="0.5" />
          <rect x="8.75" y="6.5" width="2.5" height="10" rx="0.5" />
          <rect x="13" y="4" width="2.5" height="12.5" rx="0.5" />
        </svg>
      );
    case "impact":
      return (
        <svg {...common}>
          <path d="M5.5 4.5h9M5.5 8h9M10 4.5a3.2 3.2 0 0 1 0 6.4H6.5L13.5 16" />
        </svg>
      );
    case "about":
      return (
        <svg {...common}>
          <path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H16v14H6.5A2.5 2.5 0 0 0 4 18V4.5Z" />
          <path d="M4 15.5A2 2 0 0 1 6 13.5h10" />
        </svg>
      );
    case "arch":
      return (
        <svg {...common}>
          <rect x="2.5" y="3" width="5" height="5" rx="1" />
          <rect x="12.5" y="3" width="5" height="5" rx="1" />
          <rect x="7.5" y="12" width="5" height="5" rx="1" />
          <path d="M7.5 5.5h5M5 8v2.5h5V12M15 8v2.5h-5" />
        </svg>
      );
    case "sku":
      return (
        <svg {...common}>
          <path d="M3.5 6.5L10 3l6.5 3.5v7L10 17l-6.5-3.5v-7Z" />
          <path d="M3.5 6.5L10 10l6.5-3.5M10 10v7" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="9" cy="9" r="5" />
          <path d="M13 13l3.5 3.5" />
        </svg>
      );
    case "menu":
      return (
        <svg {...common}>
          <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
        </svg>
      );
    case "close":
      return (
        <svg {...common}>
          <path d="M5 5l10 10M15 5L5 15" />
        </svg>
      );
    case "chevronLeft":
      return (
        <svg {...common}>
          <path d="M12.5 4.5L7 10l5.5 5.5" />
        </svg>
      );
    case "chevronRight":
      return (
        <svg {...common}>
          <path d="M7.5 4.5L13 10l-5.5 5.5" />
        </svg>
      );
    case "chevronDown":
      return (
        <svg {...common}>
          <path d="M5 7.5L10 12.5l5-5" />
        </svg>
      );
    case "logout":
      return (
        <svg {...common}>
          <path d="M8 4H5a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 5 16h3" />
          <path d="M12.5 6.5L16 10l-3.5 3.5M16 10H8" />
        </svg>
      );
    case "sun":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="3.5" />
          <path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M15.3 4.7L14 6M6 14l-1.3 1.3" />
        </svg>
      );
    case "moon":
      return (
        <svg {...common}>
          <path d="M15.8 12.4A6.2 6.2 0 0 1 7.6 4.2a6.8 6.8 0 1 0 8.2 8.2Z" />
        </svg>
      );
    case "store":
      return (
        <svg {...common}>
          <path d="M3.5 8.5L5 4h10l1.5 4.5" />
          <path d="M4 8.5v7.5h12V8.5" />
          <path d="M8 16v-4h4v4" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...common}>
          <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
          <path d="M3 8.5h14M7 2.5v3M13 2.5v3" />
        </svg>
      );
    case "keyboard":
      return (
        <svg {...common}>
          <rect x="2.5" y="5" width="15" height="10" rx="2" />
          <path d="M5.5 8.5h1M9.5 8.5h1M13.5 8.5h1M6.5 12h7" />
        </svg>
      );
    case "more":
      return (
        <svg {...common}>
          <circle cx="5" cy="10" r="1.2" />
          <circle cx="10" cy="10" r="1.2" />
          <circle cx="15" cy="10" r="1.2" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="M4.5 10.5l3.5 3.5 7.5-7.5" />
        </svg>
      );
    case "alert":
      return (
        <svg {...common}>
          <path d="M10 3.5l7 12.5H3l7-12.5Z" />
          <path d="M10 8.5v3.5M10 14h.01" />
        </svg>
      );
    case "eye":
      return (
        <svg {...common}>
          <path d="M2.5 10s3-5.2 7.5-5.2S17.5 10 17.5 10s-3 5.2-7.5 5.2S2.5 10 2.5 10Z" />
          <circle cx="10" cy="10" r="2.2" />
        </svg>
      );
    case "eyeOff":
      return (
        <svg {...common}>
          <path d="M3 3l14 14" />
          <path d="M8.5 5.2A7.5 7.5 0 0 1 10 4.8c4.5 0 7.5 5.2 7.5 5.2a13 13 0 0 1-2.5 3" />
          <path d="M6.2 6.8C4 8.2 2.5 10 2.5 10s3 5.2 7.5 5.2c1.2 0 2.4-.3 3.4-.8" />
        </svg>
      );
    case "download":
      return (
        <svg {...common}>
          <path d="M10 3.5v9M6.5 9L10 12.5 13.5 9" />
          <path d="M4 15.5h12" />
        </svg>
      );
    case "arrowRight":
      return (
        <svg {...common}>
          <path d="M4 10h12M11.5 5.5L16 10l-4.5 4.5" />
        </svg>
      );
    case "arrowLeft":
      return (
        <svg {...common}>
          <path d="M16 10H4M8.5 5.5L4 10l4.5 4.5" />
        </svg>
      );
    case "arrowUpRight":
      return (
        <svg {...common}>
          <path d="M6 14L14 6M7.5 6H14v6.5" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M10 3l6 2.5v4.5c0 3.7-2.6 6.5-6 7.5-3.4-1-6-3.8-6-7.5V5.5L10 3Z" />
          <path d="M7.5 10l1.8 1.8 3.4-3.6" />
        </svg>
      );
    case "layers":
      return (
        <svg {...common}>
          <path d="M10 3l7 4-7 4-7-4 7-4Z" />
          <path d="M3 10.5l7 4 7-4M3 14l7 4 7-4" />
        </svg>
      );
    case "barcode":
      return (
        <svg {...common}>
          <path d="M3 4.5v11M6 4.5v11M8.5 4.5v11M12 4.5v11M14.5 4.5v11M17 4.5v11" />
        </svg>
      );
    case "refresh":
      return (
        <svg {...common}>
          <path d="M16 10a6 6 0 1 1-1.7-4.2L16 7.5" />
          <path d="M16 3.5v4h-4" />
        </svg>
      );
    case "floor":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="5.5" height="5.5" rx="1" />
          <rect x="11.5" y="3" width="5.5" height="5.5" rx="1" />
          <rect x="3" y="11.5" width="5.5" height="5.5" rx="1" />
          <rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1" />
        </svg>
      );
    case "verify":
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="13" height="13" rx="2" />
          <path d="M7 10l2.2 2.2L13.5 8" />
        </svg>
      );
    case "hq":
      return (
        <svg {...common}>
          <path d="M3 16.5h14M5 16.5V5.5l5-2.5 5 2.5v11" />
          <path d="M8.5 8.5h3M8.5 11.5h3M9 16.5v-2.5h2v2.5" />
        </svg>
      );
    case "blindSpots":
      return (
        <svg {...common}>
          <path d="M3 5h3v3H3zM8.5 5h3v3h-3zM14 5h3v3h-3zM3 12h3v3H3zM8.5 12h3v3h-3z" />
          <path d="M14 12h3v3h-3z" strokeDasharray="2 2" />
        </svg>
      );
    case "health":
      return (
        <svg {...common}>
          <path d="M2.5 10.5h3l2-4.5 3.5 8 2.5-5.5 1.5 2h2.5" />
        </svg>
      );
    case "lab":
      return (
        <svg {...common}>
          <path d="M8 3h4M9 3v5L4.5 15.5a1.5 1.5 0 0 0 1.3 2h8.4a1.5 1.5 0 0 0 1.3-2L11 8V3" />
          <path d="M6.8 13h6.4" />
        </svg>
      );
    case "admin":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="2.75" />
          <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4" />
        </svg>
      );
    case "upload":
      return (
        <svg {...common}>
          <path d="M10 13.5v-9M6.5 8L10 4.5 13.5 8" />
          <path d="M4 15.5h12" />
        </svg>
      );
  }
}
