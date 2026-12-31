import { useState } from 'react'
import { Button, Modal } from './ui'

type Props = { open: boolean; name: string; onClose: () => void; onSave: (name: string) => Promise<void> }

export function NameDialog({ open, name, onClose, onSave }: Props) {
  return (
    <Modal title="What do you call them?" open={open} onClose={onClose}>
      <NameForm name={name} onClose={onClose} onSave={onSave} />
    </Modal>
  )
}

function NameForm({ name, onClose, onSave }: Omit<Props, 'open'>) {
  const [text, setText] = useState(name)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void onSave(text).then(onClose)
      }}
    >
      <input
        aria-label="Name"
        value={text}
        maxLength={40}
        onChange={(event) => setText(event.target.value)}
        onFocus={(event) => event.target.select()}
        className="mt-4 h-12 w-full rounded-md border-2 border-ink px-3"
      />
      <p className="mt-2 text-sm text-ash">Only you see this. Leave it empty to use their own name.</p>
      <div className="mt-5 flex justify-end gap-3">
        <Button look="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">Save</Button>
      </div>
    </form>
  )
}
