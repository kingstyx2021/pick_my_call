import { Link } from 'react-router'
import { PersonRow } from '../components/PersonRow'
import { buttonLook, CopyButton, Heading, Notice } from '../components/ui'
import { callLink, spaced } from '../lib/format'
import { usePhone } from '../store/phone'

export function ContactsPage() {
  const contacts = usePhone((state) => state.contacts)
  const line = usePhone((state) => state.line)!
  const saved = contacts.filter((person) => person.is_saved)
  const blocked = contacts.filter((person) => person.is_blocked)

  return (
    <>
      <title>Contacts | Pick My Call</title>
      <Heading>Contacts</Heading>
      {saved.length ? (
        <ul className="-mx-2 mt-3">
          {saved.map((person) => (
            <PersonRow key={person.number} person={person} note={spaced(person.number)} />
          ))}
        </ul>
      ) : (
        <div className="mt-5">
          <Notice
            title="Nobody here yet"
            action={
              <div className="flex flex-wrap gap-3">
                <CopyButton text={callLink(line.number)}>Copy my link</CopyButton>
                <Link to="/" className={buttonLook('outline')}>
                  Type a number
                </Link>
              </div>
            }
          >
            Send someone your link and they can call you from it. You can save them after the call.
          </Notice>
        </div>
      )}
      {blocked.length > 0 && (
        <section className="mt-8">
          <h2 className="text-xl font-bold">Blocked</h2>
          <ul className="mt-2">
            {blocked.map((person) => (
              <li key={person.number} className="flex min-h-12 items-center justify-between gap-3">
                <Link to={`/call/${person.number}`} className="min-w-0 truncate font-semibold hover:underline">
                  {person.name}
                </Link>
                <button
                  type="button"
                  className="min-h-12 px-2 font-semibold underline underline-offset-4"
                  onClick={() => void usePhone.getState().setContact(person.number, { blocked: false })}
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
