import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'

const looks = {
  solid: 'bg-paint text-white hover:bg-ink',
  outline: 'border-2 border-ink hover:bg-ink hover:text-white',
  cut: 'bg-cut text-white hover:bg-ink',
}
export type Look = keyof typeof looks

export const buttonLook = (look: Look = 'solid') =>
  `inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-5 font-semibold disabled:opacity-40 ${looks[look]}`

export function Button({ look, className = '', type = 'button', ...props }: ComponentProps<'button'> & { look?: Look }) {
  return <button type={type} className={`${buttonLook(look)} ${className}`} {...props} />
}

/** Shows only an icon, so it has to be given a label. */
export function IconButton({
  label,
  className = '',
  type = 'button',
  ...props
}: Omit<ComponentProps<'button'>, 'aria-label'> & { label: string }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-grid size-12 shrink-0 place-items-center rounded-full disabled:opacity-40 ${className}`}
      {...props}
    />
  )
}

export function CopyButton({ text, children, look, className }: { text: string; children: ReactNode; look?: Look; className?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (state === 'idle') return
    const timer = setTimeout(() => setState('idle'), 2500)
    return () => clearTimeout(timer)
  }, [state])
  return (
    <Button
      look={look}
      className={className}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setState('copied'),
          () => setState('failed'),
        )
      }
    >
      <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Couldn’t copy' : children}</span>
    </Button>
  )
}

export function Heading({ children }: { children: ReactNode }) {
  return <h1 className="font-stencil text-3xl">{children}</h1>
}

export function Notice({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border-l-8 border-paint py-1 pl-4">
      <p className="text-xl font-bold">{title}</p>
      {children && <div className="mt-1 text-ash">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Modal({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-ink/60" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-1/3 left-1/2 z-40 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/3 rounded-md bg-white p-6"
        >
          <Dialog.Title className="font-stencil text-2xl">{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
