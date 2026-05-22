// Inline geometric icons. Stroke icons inherit `currentColor`.

type P = { className?: string; size?: number };

function svgProps(size: number, className?: string) {
  return {
    className,
    width: size,
    height: size,
    viewBox: "0 0 24 24",
  };
}

const strokeProps = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function IconMark({ className, size = 24 }: P) {
  // Two parties meeting — overlapping rounded squares with a check.
  return (
    <svg {...svgProps(size, className)} fill="none">
      <rect x="3" y="3" width="13" height="13" rx="4" fill="#54c8ea" opacity="0.92" />
      <rect x="8" y="8" width="13" height="13" rx="4" fill="#f0a652" opacity="0.92" />
      <path
        d="M10.4 12.4l2 2 3.4-3.8"
        stroke="#0c0f16"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

export function IconBolt({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} fill="currentColor">
      <path d="M13 2L4.5 13.2c-.4.5 0 1.3.7 1.3H10l-1.4 7.2c-.1.7.8 1.1 1.3.6L19.5 11c.4-.5 0-1.3-.7-1.3H14l1.3-6.9c.1-.7-.8-1.1-1.3-.5z" />
    </svg>
  );
}

export function IconShield({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps}>
      <path d="M12 3l7 3v5c0 5-3.2 8.4-7 9.6C8.2 19.4 5 16 5 11V6l7-3z" />
      <path d="M9 11.5l2 2 4-4.5" />
    </svg>
  );
}

export function IconCheck({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps} strokeWidth={2.4}>
      <path d="M5 12.5l4.5 4.5L19 6.5" />
    </svg>
  );
}

export function IconSeal({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 12.2l2.4 2.4 4.6-5" strokeWidth={2.2} />
    </svg>
  );
}

export function IconArrow({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps}>
      <path d="M4 12h15" />
      <path d="M13 6l6 6-6 6" />
    </svg>
  );
}

export function IconLock({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps}>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 018 0v2.5" />
      <circle cx="12" cy="15" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconDoc({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps}>
      <path d="M7 3h7l5 5v13H7z" />
      <path d="M14 3v5h5" />
      <path d="M10 13h6M10 16.5h6" />
    </svg>
  );
}

export function IconPause({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} fill="currentColor">
      <rect x="8" y="6" width="3" height="12" rx="1.2" />
      <rect x="13" y="6" width="3" height="12" rx="1.2" />
    </svg>
  );
}

export function IconRefresh({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps}>
      <path d="M20 11a8 8 0 10-2.3 6.6" />
      <path d="M20 4.5V11h-6.5" />
    </svg>
  );
}

export function IconX({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps} strokeWidth={2.2}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </svg>
  );
}

export function IconSpark({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} fill="currentColor">
      <path d="M12 2.5l1.9 6.1 6.1 1.9-6.1 1.9L12 18.5l-1.9-6.1L4 10.5l6.1-1.9z" />
    </svg>
  );
}

export function IconCoin({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v9M9.5 9.8c0-1.2 1.1-1.9 2.5-1.9s2.5.7 2.5 1.9c0 2.6-5 1.4-5 4 0 1.2 1.1 2 2.5 2s2.5-.8 2.5-2" />
    </svg>
  );
}

export function IconDownload({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps}>
      <path d="M12 3.5v11.5" />
      <path d="M7.5 10.5l4.5 4.5 4.5-4.5" />
      <path d="M5 20h14" />
    </svg>
  );
}

export function IconMail({ className, size = 18 }: P) {
  return (
    <svg {...svgProps(size, className)} {...strokeProps}>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3.5 7l8.5 6 8.5-6" />
    </svg>
  );
}
