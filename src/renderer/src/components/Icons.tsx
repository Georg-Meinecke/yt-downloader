import type { ReactNode } from 'react'

function Svg ({
  children,
  size = 20,
  className
}: {
  children: ReactNode
  size?: number
  className?: string
}): ReactNode {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function IconVideo ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <rect x="2" y="6" width="14" height="12" rx="2.5" />
      <path d="m16 10 6-3.5v11L16 14" />
    </Svg>
  )
}

export function IconMusic ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="17" cy="16" r="3" />
    </Svg>
  )
}

export function IconLayers ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
      <path d="m3 17 9 5 9-5" />
    </Svg>
  )
}

export function IconGear ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </Svg>
  )
}

export function IconFolder ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2Z" />
    </Svg>
  )
}

export function IconDownload ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
      <path d="M12 15V3" />
    </Svg>
  )
}

export function IconPaste ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    </Svg>
  )
}

export function IconRefresh ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M23 4v6h-6" />
      <path d="M1 20v-6h6" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10" />
      <path d="M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </Svg>
  )
}

export function IconTrash ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M10 11v6M14 11v6" />
    </Svg>
  )
}

export function IconX ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M18 6 6 18M6 6l12 12" />
    </Svg>
  )
}

export function IconCheck ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="m20 6-11 11-5-5" />
    </Svg>
  )
}

export function IconExternal ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
    </Svg>
  )
}

export function IconFile ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6" />
      <path d="M9 15h6M9 11h2" />
    </Svg>
  )
}

export function IconHistory ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M3 3v6h6" />
      <path d="M3.5 9a9 9 0 1 0 2.1-3.4L3 9" />
      <path d="M12 7v5l3 2" />
    </Svg>
  )
}

export function IconImage ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <rect x="3" y="3" width="18" height="18" rx="2.5" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="m21 15-5-5L5 21" />
    </Svg>
  )
}

export function IconSliders ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" />
      <path d="M1 14h6M9 8h6M17 16h6" />
    </Svg>
  )
}

export function IconEye ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </Svg>
  )
}

export function IconThumbUp ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3Z" />
      <path d="M7 10 12.4 3.2A2.4 2.4 0 0 1 14.7 6L13.9 9H19a2 2 0 0 1 2 2.5l-1.6 7A2 2 0 0 1 17.4 20H7" />
    </Svg>
  )
}

export function IconThumbDown ({
  size,
  className
}: {
  size?: number
  className?: string
}): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M17 14V3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-3Z" />
      <path d="M17 14 11.6 20.8A2.4 2.4 0 0 1 9.3 18l.8-3H5a2 2 0 0 1-2-2.5l1.6-7A2 2 0 0 1 6.6 4H17" />
    </Svg>
  )
}

export function IconComment ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M21 11.5a8.5 8.5 0 0 1-9 8.5 9.6 9.6 0 0 1-3.3-.6L3 21l1.7-4.4A8.5 8.5 0 1 1 21 11.5Z" />
    </Svg>
  )
}

export function IconCalendar ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </Svg>
  )
}

export function IconChevron ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  )
}

export function IconTag ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M12.6 3H20a1 1 0 0 1 1 1v7.4a2 2 0 0 1-.6 1.4l-7.6 7.6a2 2 0 0 1-2.8 0l-6.4-6.4a2 2 0 0 1 0-2.8l7.6-7.6a2 2 0 0 1 1.4-.6Z" />
      <circle cx="16.6" cy="7.4" r="1.3" />
    </Svg>
  )
}

export function IconUsers ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M16 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20" />
      <circle cx="9" cy="7" r="3.2" />
      <path d="M22 20v-1.5a4 4 0 0 0-3-3.87" />
      <path d="M16.5 4.13a4 4 0 0 1 0 5.74" />
    </Svg>
  )
}

export function IconStar ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z" />
    </Svg>
  )
}

export function IconPause ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M8 4v16" />
      <path d="M16 4v16" />
    </Svg>
  )
}

export function IconPlay ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="m7 4 13 8-13 8V4Z" />
    </Svg>
  )
}

export function IconList ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3.5 6h.01" />
      <path d="M3.5 12h.01" />
      <path d="M3.5 18h.01" />
    </Svg>
  )
}

export function IconTerminal ({ size, className }: { size?: number; className?: string }): ReactNode {
  return (
    <Svg size={size} className={className}>
      <path d="m5 7 5 5-5 5" />
      <path d="M12 17h7" />
    </Svg>
  )
}
