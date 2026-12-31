import { Link } from 'react-router'
import { Button, buttonLook, Notice } from '../components/ui'

export function NotFoundPage() {
  return (
    <>
      <title>Not found | Pick My Call</title>
      <Notice title="There’s nothing at this address" action={<Link to="/" className={buttonLook()}>Go to the keypad</Link>}>
        The link may be wrong. Numbers have eight digits.
      </Notice>
    </>
  )
}

export function CrashPage() {
  return (
    <main className="p-6 sm:p-10">
      <title>Pick My Call stopped working</title>
      <Notice title="Pick My Call stopped working" action={<Button onClick={() => location.assign('/')}>Reload</Button>}>
        Something broke on this page. Your line and contacts are safe. Reload to carry on.
      </Notice>
    </main>
  )
}

/** Shown until the Supabase keys are filled in. */
export function ConnectPage() {
  return (
    <main className="max-w-xl p-6 sm:p-10">
      <title>Pick My Call</title>
      {import.meta.env.DEV ? (
        <Notice title="Connect Supabase and Agora first">
          <ol className="mt-2 grid list-decimal gap-1 pl-5">
            <li>Copy .env.example to .env.</li>
            <li>Fill in the four values.</li>
            <li>Restart npm run dev.</li>
          </ol>
          <p className="mt-2">The README has the full steps, including the database.</p>
        </Notice>
      ) : (
        <Notice title="Pick My Call isn’t open yet">The site’s owner still has to finish setting it up.</Notice>
      )}
    </main>
  )
}
