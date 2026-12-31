import { Contact, History, Hash, X } from 'lucide-react'
import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { callLink, spaced } from '../lib/format'
import { PROBLEMS } from '../lib/problems'
import { isConnected } from '../lib/supabase'
import { selectUnseen, usePhone } from '../store/phone'
import { ConnectPage } from '../pages/ErrorPages'
import { WelcomePage } from '../pages/WelcomePage'
import { CallScreen } from './CallScreen'
import { Umbrella } from './Umbrella'
import { Button, CopyButton, IconButton, Notice } from './ui'

const TABS = [
  { to: '/', label: 'Keypad', Icon: Hash },
  { to: '/contacts', label: 'Contacts', Icon: Contact },
  { to: '/log', label: 'Calls', Icon: History },
]

export function Layout() {
  const status = usePhone((state) => state.status)
  const problem = usePhone((state) => state.problem)

  if (!isConnected) return <ConnectPage />
  if (status === 'new') return <WelcomePage />
  if (status === 'loading') return <p role="status" className="p-8">Opening your line</p>
  if (status === 'failed') {
    return (
      <main className="p-6 sm:p-10">
        <Notice title="Your line didn’t open" action={<Button onClick={() => void usePhone.getState().boot()}>Try again</Button>}>
          {PROBLEMS[problem ?? 'unavailable']}
        </Notice>
      </main>
    )
  }

  return (
    <>
      <a
        href="#main"
        className="sr-only z-50 bg-ink px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <div className="lg:grid lg:h-dvh lg:grid-cols-[26rem_minmax(0,1fr)]">
        <div className="flex min-h-dvh flex-col bg-white lg:min-h-0">
          <MyBar />
          <main id="main" tabIndex={-1} className="flex-1 px-4 pt-5 pb-28 outline-none lg:overflow-y-auto lg:pb-6">
            <Outlet />
          </main>
          <Tabs />
        </div>
        <Stand />
      </div>
      <Toast />
      <CallScreen />
    </>
  )
}

function MyBar() {
  const line = usePhone((state) => state.line)!
  return (
    <Link to="/me" aria-label={`Your line: ${line.name}, ${spaced(line.number)}`} className="flex items-center gap-3 bg-paint px-4 py-3 text-white lg:hidden">
      <Umbrella look={line.umbrella} className="size-10 shrink-0" />
      <span className="min-w-0 flex-1 truncate font-semibold">{line.name}</span>
      <span className="font-stencil text-xl">{spaced(line.number)}</span>
    </Link>
  )
}

function Tabs() {
  const unseen = usePhone(selectUnseen)
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 border-t border-kerb bg-white pb-[env(safe-area-inset-bottom)] lg:static"
    >
      {TABS.map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) =>
            `relative grid h-16 place-content-center justify-items-center gap-0.5 text-sm font-semibold ${
              isActive ? 'bg-pavement text-paint' : 'text-ash hover:text-ink'
            }`
          }
        >
          <Icon aria-hidden className="size-5" />
          {label}
          {to === '/log' && unseen > 0 && (
            <span className="absolute top-2 left-1/2 ml-3 min-w-5 rounded-full bg-cut px-1.5 text-center text-xs leading-5 text-white">
              {unseen}
              <span className="sr-only"> missed</span>
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

/** The kiosk itself, on screens with room for it. */
function Stand() {
  const line = usePhone((state) => state.line)!
  return (
    <aside aria-label="Your line" className="on-colour relative hidden overflow-hidden bg-paint text-white lg:block">
      <Umbrella look={line.umbrella} className="absolute top-1/2 left-1/2 size-[max(64rem,135%)] -translate-x-1/3 -translate-y-1/2 opacity-95" />
      <div className="absolute bottom-10 left-10 bg-paint px-8 py-7">
        <p className="font-stencil text-4xl">Pick My Call</p>
        <p className="mt-5">{line.name} is on</p>
        <p className="font-stencil text-6xl xl:text-7xl">{spaced(line.number)}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <CopyButton text={callLink(line.number)} className="bg-white! text-ink! hover:bg-ink! hover:text-white!">
            Copy my link
          </CopyButton>
          <Link to="/me" className="px-2 py-3 font-semibold underline underline-offset-4">
            Change my name or umbrella
          </Link>
        </div>
      </div>
    </aside>
  )
}

function Toast() {
  const toast = usePhone((state) => state.toast)
  const { pathname } = useLocation()
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => usePhone.setState({ toast: null }), toast.callBack ? 12_000 : 4000)
    return () => clearTimeout(timer)
  }, [toast])

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex justify-center px-4 lg:justify-start">
      {toast && (
        <div className="pointer-events-auto flex min-h-12 items-center gap-1 rounded-md bg-ink pl-4 text-white">
          <span className="font-semibold">{toast.text}</span>
          {toast.callBack && pathname !== `/call/${toast.callBack}` && (
            <Link
              to={`/call/${toast.callBack}`}
              onClick={() => usePhone.setState({ toast: null })}
              className="px-3 py-3 font-semibold underline underline-offset-4"
            >
              Call back
            </Link>
          )}
          <IconButton label="Close message" onClick={() => usePhone.setState({ toast: null })}>
            <X aria-hidden className="size-4" />
          </IconButton>
        </div>
      )}
    </div>
  )
}
