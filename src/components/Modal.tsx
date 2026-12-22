import React, { useId } from 'react'
import { XIcon as X } from '@phosphor-icons/react'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full'
  /** A max-width class for a dialog drawn at its own width, e.g. 'max-w-[560px]'. Wins over size. */
  width?: string
  /** A line under the title. */
  subtitle?: React.ReactNode
  /** Tags shown above the title, e.g. a record's category and status. */
  above?: React.ReactNode
  /** What a screen reader calls the X button. */
  closeLabel?: string
}

const sizeClasses = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  full: 'max-w-[min(1500px,calc(100vw-48px))] h-[calc(100vh-48px)]',
}

export default function Modal({ isOpen, onClose, title, children, size = 'md', width, subtitle, above, closeLabel = 'Close' }: ModalProps) {
  const titleId = useId()
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Dimmed, not blurred. backdrop-filter over the whole viewport makes the
          browser re-blur everything behind this layer on every repaint, and a
          native date picker opening on top of it turns every mouse move into
          another full-screen blur - which is why picking a date inside a modal
          crawled. The dim alone separates the dialog from the page and costs
          nothing. */}
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative bg-white rounded-2xl shadow-2xl w-full ${width ?? sizeClasses[size]} max-h-[90vh] flex flex-col`}
      >
        <div className={`flex justify-between px-6 py-4 border-b border-slate-100 ${subtitle || above ? 'items-start gap-3' : 'items-center'}`}>
          <div className="min-w-0">
            {above && <div className="mb-1.5 flex flex-wrap gap-1.5">{above}</div>}
            <h3 id={titleId} className="text-lg font-semibold text-slate-800">{title}</h3>
            {subtitle && <div className="mt-1 text-[13px] text-gray-500">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg p-1.5 transition-colors"
          >
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 px-6 py-4">{children}</div>
      </div>
    </div>
  )
}
