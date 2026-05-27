import type { ReactNode } from 'react'

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  const valid = /^[0-9a-fA-F]{6}$/.test(clean)
  if (!valid) return hex
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

interface WaitTimesHospitalCardProps {
  name: string
  waitMinutes: number
  ambulancesEnRoute: number
  ambulancesAtHospital: number
  badgeBorderColor: string
  badgeTextColor: string
  footerSlot?: ReactNode
  className?: string
}

export function WaitTimesHospitalCard({
  name,
  waitMinutes,
  ambulancesEnRoute,
  ambulancesAtHospital,
  badgeBorderColor,
  badgeTextColor,
  footerSlot,
  className = '',
}: WaitTimesHospitalCardProps) {
  return (
    <div className={`w-full rounded-2xl bg-white dark:bg-[#1a1a2e] border border-slate-200 dark:border-white/15 p-4 transition-colors shadow-sm ${className}`}>
      <div className="flex flex-col gap-3">
        {/* Top row: name + min wait badge */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-base md:text-lg leading-snug break-words text-slate-900 dark:text-white">
              {name}
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-[11px] md:text-xs items-center">
              <div className="px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 border border-black/10 dark:border-white/15 text-slate-600 dark:text-white/80">
                <span className="font-semibold">{ambulancesEnRoute}</span>{' '}
                en route
              </div>
              <div className="px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 border border-black/10 dark:border-white/15 text-slate-600 dark:text-white/80">
                <span className="font-semibold">{ambulancesAtHospital}</span>{' '}
                at hospital
              </div>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1 text-right">
            <span
              className="inline-block text-2xl md:text-3xl font-bold rounded-xl px-3 py-1 min-w-[3.25rem] text-center bg-black/20 dark:bg-black/40 border-2 border-white/25"
              style={{
                borderColor: badgeBorderColor,
                color: badgeTextColor,
                backgroundColor: hexToRgba(badgeBorderColor, 0.16),
              }}
            >
              {waitMinutes}
            </span>
            <span className="text-[11px] text-slate-400 dark:text-white/65 uppercase tracking-wide">
              Offload Time
            </span>
          </div>
        </div>

        {footerSlot && (
          <div className="text-[11px] md:text-xs text-slate-500 dark:text-white/70">
            {footerSlot}
          </div>
        )}
      </div>
    </div>
  )
}
