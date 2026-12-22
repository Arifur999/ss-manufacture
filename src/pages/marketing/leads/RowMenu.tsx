import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DotsThreeIcon as More } from '@phosphor-icons/react'
import { cn } from '../../../lib/utils'

export type RowMenuItem = { label: string; icon: ReactNode; onClick: () => void; danger?: boolean; success?: boolean; divider?: boolean }

const MENU_WIDTH = 190

/**
 * The ⋯ menu at the end of a row.
 *
 * Drawn fixed against the button rather than inside the cell: the table sits
 * in a horizontally scrolling box that would clip a menu opened near its edge.
 * It opens upwards when there is no room below.
 */
export default function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!place) return
    const close = (event: Event) => {
      if (event.type === 'keydown' && (event as KeyboardEvent).key !== 'Escape') return
      if (event.type === 'mousedown' && (menuRef.current?.contains(event.target as Node) || buttonRef.current?.contains(event.target as Node))) return
      setPlace(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [place])

  function toggle() {
    if (place) {
      setPlace(null)
      return
    }
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8))
    const roomBelow = window.innerHeight - rect.bottom
    setPlace(roomBelow < items.length * 38 + 24
      ? { left, bottom: window.innerHeight - rect.top + 4 }
      : { left, top: rect.bottom + 4 })
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(place)}
        className={cn(
          'inline-flex h-8 w-[34px] items-center justify-center rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-100',
          place ? 'bg-gray-100' : 'bg-white',
        )}
      >
        <More size={18} weight="bold" />
      </button>
      {place && (
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-40 rounded-xl border border-gray-200 bg-white p-1.5 shadow-[0_16px_36px_rgba(0,0,0,0.16)]"
          style={{ left: place.left, top: place.top, bottom: place.bottom, width: MENU_WIDTH }}
        >
          {items.map(item => (
            <div key={item.label}>
              {item.divider && <div className="mx-1.5 my-1 h-px bg-[#f1f2f4]" />}
              <button
                type="button"
                role="menuitem"
                onClick={() => { setPlace(null); item.onClick() }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-3 py-[9px] text-left text-[13.5px]',
                  item.danger ? 'text-red-600 hover:bg-red-50' : item.success ? 'text-green-700 hover:bg-green-50' : 'text-gray-900 hover:bg-gray-50',
                )}
              >
                {item.icon}
                {item.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
