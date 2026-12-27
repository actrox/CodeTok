import type { SVGProps } from "react";

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  size?: number;
  filled?: boolean;
}

function baseProps(size: number, props: IconProps) {
  const { className, filled, ...rest } = props;
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
    ...rest,
  };
}

export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#ct-logo)" />
      <path
        d="M12.4 10.2 7.6 16l4.8 5.8M19.6 10.2 24.4 16l-4.8 5.8M17.5 8.6l-3 14.8"
        fill="none"
        stroke="#04110f"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id="ct-logo" x1="3" y1="2" x2="29" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7cf7dc" />
          <stop offset="1" stopColor="#22b8a0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function IconCards(props: IconProps) {
  const { size = 22, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <rect x="7" y="3.5" width="12.5" height="15.5" rx="3" />
      <path d="M4.5 7v11.5a2 2 0 0 0 2 2H16" />
    </svg>
  );
}

export function IconLibrary(props: IconProps) {
  const { size = 22, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <rect x="4" y="4" width="6.5" height="16" rx="1.6" />
      <rect x="13.5" y="4" width="6.5" height="16" rx="1.6" />
      <path d="M6.5 17h1.5M16 17h1.5" />
    </svg>
  );
}

export function IconStats(props: IconProps) {
  const { size = 22, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M4 20V4" />
      <path d="M4 20h16" />
      <rect x="7.5" y="12" width="3" height="5" rx="0.8" />
      <rect x="12.5" y="7" width="3" height="10" rx="0.8" />
      <rect x="17.5" y="10" width="3" height="7" rx="0.8" />
    </svg>
  );
}

export function IconSettings(props: IconProps) {
  const { size = 22, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M5 7h14M5 12h14M5 17h14" />
      <circle cx="9" cy="7" r="2" />
      <circle cx="15" cy="12" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  );
}

export function IconPlus(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconFilter(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}

export function IconStar(props: IconProps) {
  const { size = 18, filled = false, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)} fill={filled ? "currentColor" : "none"}>
      <path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9L12 3.6Z" />
    </svg>
  );
}

export function IconFlag(props: IconProps) {
  const { size = 18, filled = false, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)} fill={filled ? "currentColor" : "none"}>
      <path d="M5.5 21V4.2" />
      <path d="M5.5 4.8c4.1-1.6 6.6 1.8 10.8.6v8.2c-4.2 1.2-6.7-2.2-10.8-.6" />
    </svg>
  );
}

export function IconChevronUp(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="m6 14.5 6-6 6 6" />
    </svg>
  );
}

export function IconChevronDown(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="m6 9.5 6 6 6-6" />
    </svg>
  );
}

export function IconSkip(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="m5 6 8 6-8 6V6ZM18 6v12" />
    </svg>
  );
}

export function IconCheck(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="m4.5 12.5 5 5 10-11" />
    </svg>
  );
}

export function IconX(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="m5.5 5.5 13 13M18.5 5.5l-13 13" />
    </svg>
  );
}

export function IconEdit(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M4 20h4.2l10.6-10.6a2.3 2.3 0 0 0-3.2-3.2L5 16.8V20Z" />
      <path d="m13.7 7.1 3.2 3.2" />
    </svg>
  );
}

export function IconTrash(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l.8 12.5h9.4L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  );
}

export function IconPause(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M8 5v14M16 5v14" strokeWidth="2.4" />
    </svg>
  );
}

export function IconPlay(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M7 4.5v15l12-7.5L7 4.5Z" />
    </svg>
  );
}

export function IconDownload(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M12 3.5v11M7.5 10 12 14.5 16.5 10M4.5 17.5v2h15v-2" />
    </svg>
  );
}

export function IconUpload(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M12 14.5v-11M7.5 8 12 3.5 16.5 8M4.5 17.5v2h15v-2" />
    </svg>
  );
}

export function IconRefresh(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4.8h-4.8" />
    </svg>
  );
}

export function IconSparkles(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M11 3.5 12.7 8l4.3 1.7-4.3 1.7L11 15.8 9.3 11.4 5 9.7 9.3 8 11 3.5Z" />
      <path d="m18 14 .7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z" />
    </svg>
  );
}

export function IconSearch(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 4.5 4.5" />
    </svg>
  );
}

export function IconClock(props: IconProps) {
  const { size = 18, ...rest } = props;
  return (
    <svg {...baseProps(size, rest)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

export function IconInfo({ size = 18, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 10.5v5" />
      <circle cx="12" cy="7.6" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconShield({ size = 18, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M12 3.2 5 6v5.4c0 4 2.7 7.4 7 9.4 4.3-2 7-5.4 7-9.4V6l-7-2.8Z" />
      <path d="m8.8 11.9 2.2 2.2 4.2-4.6" />
    </svg>
  );
}

export function IconDatabase({ size = 18, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
      <path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
    </svg>
  );
}
