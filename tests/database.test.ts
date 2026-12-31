import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

/**
 * Runs setup.sql on a real Postgres engine, in memory, then makes calls as
 * different people. Only the parts Supabase provides are stand-ins.
 */
const SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;

  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

  create schema realtime;
  grant usage on schema realtime to anon, authenticated, service_role;
  create table realtime.messages (
    id bigserial primary key, topic text, extension text, event text, payload jsonb, private boolean);
  alter table realtime.messages enable row level security;
  grant select on realtime.messages to authenticated, anon;
  create function realtime.topic() returns text language sql stable as
    $$ select nullif(current_setting('realtime.topic', true), '') $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
    returns void language sql as
    $$ insert into realtime.messages (topic, extension, event, payload, private) values (topic, 'broadcast', event, payload, private) $$;
`
const id = (letter: string) => `00000000-0000-0000-0000-00000000000${letter}`
const [ADA, BAYO, CHI] = [id('a'), id('b'), id('c')]

type Call = {
  id: string
  kind: string
  status: string
  is_outgoing: boolean
  number: string
  name: string
  is_saved: boolean
}

let db: PGlite
let numbers: Record<string, string> = {}

/** Runs one statement as a person, or as a visitor who isn't signed in. */
async function as<Row = Record<string, unknown>>(who: string | null, sql: string, params: unknown[] = [], topic = '') {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('realtime.topic', $2, true)`, [who ?? '', topic])
    await tx.exec(`set local role ${who ? 'authenticated' : 'anon'}`)
    return (await tx.query<Row>(sql, params)).rows
  })
}

const openLine = async (who: string, name: string) =>
  (await as<{ number: string }>(who, 'select * from public.open_line($1, 0)', [name]))[0]!.number
const start = async (from: string, to: string, kind = 'voice') =>
  (await as<{ start_call: string }>(from, 'select public.start_call($1, $2)', [numbers[to], kind]))[0]!.start_call
const answer = (who: string, call: string) => as(who, 'select public.answer_call($1)', [call])
const end = (who: string, call: string) => as(who, 'select public.end_call($1)', [call])
const log = (who: string) => as<Call>(who, 'select * from public.my_calls()')
const seat = async (who: string, call: string) =>
  (await as<{ call_seat: number | null }>(who, 'select public.call_seat($1)', [call]))[0]!.call_seat
const setContact = (who: string, them: string, fields: string) =>
  as(who, `select public.set_contact(their_number => $1, ${fields})`, [numbers[them]])
const later = (seconds: number) =>
  db.exec(`update public.calls set started_at = started_at - interval '${seconds} seconds', beat_at = beat_at - interval '${seconds} seconds'`)

beforeAll(async () => {
  db = await PGlite.create()
  await db.exec(SUPABASE)
  const setup = readFileSync(new URL('../supabase/setup.sql', import.meta.url), 'utf8')
  await db.exec(setup)
  // Running it a second time has to work too.
  await db.exec(setup)
}, 60_000)

beforeEach(async () => {
  await db.exec(`truncate realtime.messages, public.calls, public.contacts, public.lines, auth.users cascade;
    insert into auth.users (id) values ('${ADA}'), ('${BAYO}'), ('${CHI}');`)
  numbers = { [ADA]: await openLine(ADA, 'Ada'), [BAYO]: await openLine(BAYO, 'Bayo'), [CHI]: await openLine(CHI, 'Chi') }
})

describe('lines', () => {
  it('gives everyone a different eight-digit number, and keeps it when the name changes', async () => {
    expect(new Set(Object.values(numbers)).size).toBe(3)
    expect(numbers[ADA]).toMatch(/^[2-9]\d{7}$/)
    expect(await openLine(ADA, '  Adaeze ')).toBe(numbers[ADA])
    expect(await as(ADA, 'select name from public.my_line()')).toEqual([{ name: 'Adaeze' }])
  })

  it('finds an exact number and nothing else', async () => {
    const find = (wanted: string) => as(ADA, 'select name, is_me from public.find_line($1)', [wanted])
    expect(await find(numbers[BAYO]!)).toEqual([{ name: 'Bayo', is_me: false }])
    expect(await find(numbers[ADA]!)).toEqual([{ name: 'Ada', is_me: true }])
    expect(await find('%')).toEqual([])
    expect(await find(numbers[BAYO]!.slice(0, 7))).toEqual([])
  })

  it('keeps every table closed, even to people who are signed in', async () => {
    for (const table of ['lines', 'contacts', 'calls']) {
      await expect(as(ADA, `select * from public.${table}`)).rejects.toThrow(/permission denied/)
      await expect(as(null, `select * from public.${table}`)).rejects.toThrow(/permission denied/)
      await expect(as(ADA, `delete from public.${table}`)).rejects.toThrow(/permission denied/)
    }
  })

  it('keeps every function closed to visitors, and the helpers closed to everyone', async () => {
    for (const call of ['my_calls()', `find_line('1')`, `start_call('1', 'voice')`, `open_line('x', 0)`]) {
      await expect(as(null, `select public.${call}`)).rejects.toThrow(/permission denied/)
    }
    await expect(as(ADA, `select public.pmc_settle('${BAYO}')`)).rejects.toThrow(/permission denied/)
  })
})

describe('a normal call', () => {
  it('rings, gets picked and ends', async () => {
    const call = await start(ADA, BAYO)
    expect(await log(BAYO)).toMatchObject([{ id: call, status: 'ringing', is_outgoing: false, name: 'Ada' }])
    await answer(BAYO, call)
    expect(await log(ADA)).toMatchObject([{ status: 'live', is_outgoing: true, name: 'Bayo' }])
    expect([await seat(ADA, call), await seat(BAYO, call)]).toEqual([1, 2])
    await end(ADA, call)
    expect(await log(BAYO)).toMatchObject([{ status: 'ended' }])
    expect(await seat(ADA, call)).toBeNull()
  })

  it('only gives the audio key to the two people on the call, and only while it’s live', async () => {
    const call = await start(ADA, BAYO)
    expect(await seat(ADA, call)).toBeNull()
    await answer(BAYO, call)
    expect(await seat(CHI, call)).toBeNull()
  })

  it('lets nobody else pick or end it', async () => {
    const call = await start(ADA, BAYO)
    await expect(answer(CHI, call)).rejects.toThrow('call_over')
    await expect(answer(ADA, call)).rejects.toThrow('call_over')
    await end(CHI, call)
    expect(await log(BAYO)).toMatchObject([{ status: 'ringing' }])
  })

  it('can’t be picked after the caller gives up', async () => {
    const call = await start(ADA, BAYO)
    await end(ADA, call)
    await expect(answer(BAYO, call)).rejects.toThrow('call_over')
    expect(await log(BAYO)).toMatchObject([{ status: 'missed' }])
  })

  it('doesn’t tell the caller they were refused', async () => {
    const call = await start(ADA, BAYO)
    await end(BAYO, call)
    expect(await log(BAYO)).toMatchObject([{ status: 'declined' }])
    expect(await log(ADA)).toMatchObject([{ status: 'missed' }])
  })
})

describe('awkward moments', () => {
  it('connects two people who call each other at the same time', async () => {
    const first = await start(ADA, BAYO)
    expect(await start(BAYO, ADA)).toBe(first)
    expect(await log(ADA)).toMatchObject([{ status: 'live' }])
    expect(await log(ADA)).toHaveLength(1)
  })

  it('says busy when someone is on another call, and logs it for them', async () => {
    await answer(BAYO, await start(ADA, BAYO))
    await start(CHI, BAYO)
    expect(await log(CHI)).toMatchObject([{ status: 'busy' }])
    expect((await log(BAYO)).map((call) => call.status).sort()).toEqual(['busy', 'live'])
  })

  it('won’t start a second call while one is going', async () => {
    await start(ADA, BAYO)
    await expect(start(ADA, CHI)).rejects.toThrow('already_calling')
  })

  it('stops ringing by itself when the caller’s phone dies', async () => {
    const call = await start(ADA, BAYO)
    await later(40)
    expect(await log(BAYO)).toMatchObject([{ status: 'missed' }])
    await expect(answer(BAYO, call)).rejects.toThrow('call_over')
  })

  it('frees both lines when a call goes quiet', async () => {
    const call = await start(ADA, BAYO)
    await answer(BAYO, call)
    await later(50)
    await as(ADA, 'select public.keep_call($1)', [call])
    await later(50)
    expect(await log(BAYO)).toMatchObject([{ status: 'live' }])
    await later(20)
    expect(await log(BAYO)).toMatchObject([{ status: 'ended' }])
    expect(await as(ADA, 'select public.keep_call($1)', [call])).toEqual([{ keep_call: false }])
    await start(CHI, BAYO)
    expect((await log(CHI))[0]!.status).toBe('ringing')
  })

  it('refuses wrong numbers and your own', async () => {
    await expect(as(ADA, `select public.start_call('10000000', 'voice')`)).rejects.toThrow('no_such_number')
    await expect(start(ADA, ADA)).rejects.toThrow('own_number')
    await expect(start(ADA, BAYO, 'fax')).rejects.toThrow(/check constraint/)
  })
})

describe('flashing', () => {
  it('leaves a mark without ringing or using the line', async () => {
    await start(ADA, BAYO, 'flash')
    expect(await log(BAYO)).toMatchObject([{ kind: 'flash', status: 'flash', is_outgoing: false }])
    await start(BAYO, ADA)
    expect((await log(ADA))[0]).toMatchObject({ status: 'ringing' })
  })

  it('stops someone who keeps doing it', async () => {
    for (let i = 0; i < 6; i++) await start(ADA, BAYO, 'flash')
    await expect(start(ADA, BAYO, 'flash')).rejects.toThrow('too_many_calls')
    await start(ADA, CHI, 'flash')
  })
})

describe('contacts and blocking', () => {
  it('uses the name you gave someone, on your side only', async () => {
    await setContact(ADA, BAYO, `new_nickname => 'Brother B', saved => true`)
    await start(BAYO, ADA)
    expect(await log(ADA)).toMatchObject([{ name: 'Brother B', is_saved: true }])
    expect(await log(BAYO)).toMatchObject([{ name: 'Ada', is_saved: false }])
    await setContact(ADA, BAYO, `saved => false`)
    expect(await as(ADA, 'select * from public.my_contacts()')).toEqual([])
  })

  it('rings out for a blocked caller, who isn’t told, and stays silent for the person they called', async () => {
    await setContact(BAYO, ADA, `blocked => true`)
    await db.exec('truncate realtime.messages')
    const call = await start(ADA, BAYO)
    expect(await log(ADA)).toMatchObject([{ status: 'ringing' }])
    expect(await log(BAYO)).toEqual([])
    await expect(answer(BAYO, call)).rejects.toThrow('call_over')
    const topics = (await db.query<{ topic: string }>('select topic from realtime.messages')).rows
    expect(topics).toEqual([{ topic: `line:${ADA}` }])
    // The line isn't engaged for anyone else either.
    await start(CHI, BAYO)
    expect(await log(CHI)).toMatchObject([{ status: 'ringing' }])
  })

  it('cuts the call when you block someone in the middle of it', async () => {
    const call = await start(ADA, BAYO)
    await answer(BAYO, call)
    await setContact(BAYO, ADA, `blocked => true`)
    expect(await seat(ADA, call)).toBeNull()
  })
})

describe('live updates', () => {
  it('nudges both people with nothing private inside', async () => {
    await db.exec('truncate realtime.messages')
    await start(ADA, BAYO)
    const sent = (await db.query('select topic, payload, private from realtime.messages order by topic')).rows
    expect(sent).toEqual([
      { topic: `line:${ADA}`, payload: {}, private: true },
      { topic: `line:${BAYO}`, payload: {}, private: true },
    ])
  })

  it('lets people listen to their own line only', async () => {
    await start(ADA, BAYO)
    const listen = (who: string | null, topic: string) => as(who, 'select 1 from realtime.messages limit 1', [], topic)
    expect(await listen(BAYO, `line:${BAYO}`)).toHaveLength(1)
    expect(await listen(CHI, `line:${BAYO}`)).toEqual([])
    expect(await listen(null, `line:${BAYO}`)).toEqual([])
  })

  it('still makes the call when live updates are down', async () => {
    await db.exec('alter function realtime.send(jsonb, text, text, boolean) rename to send_off')
    try {
      await start(ADA, BAYO)
      expect(await log(BAYO)).toMatchObject([{ status: 'ringing' }])
    } finally {
      await db.exec('alter function realtime.send_off(jsonb, text, text, boolean) rename to send')
    }
  })
})

describe('the call log', () => {
  it('clears for one person only, and keeps a call that’s going on', async () => {
    await end(ADA, await start(ADA, BAYO))
    const live = await start(ADA, BAYO)
    await as(BAYO, 'select public.clear_my_calls()')
    expect((await log(BAYO)).map((call) => call.id)).toEqual([live])
    expect(await log(ADA)).toHaveLength(2)
  })

  it('forgets calls after 30 days', async () => {
    await end(ADA, await start(ADA, BAYO))
    await later(31 * 24 * 3600)
    expect(await log(ADA)).toEqual([])
  })
})
