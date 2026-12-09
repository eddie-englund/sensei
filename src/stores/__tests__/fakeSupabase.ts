// A small in-memory stand-in for the Supabase query builder. It supports the
// filters the feedback store uses on flat tables. A table can also have a
// `selectOverride`, for queries with nested embeds that the fake cannot join.

type Row = Record<string, unknown>
type Filter = (row: Row) => boolean

export interface FakeDb {
  tables: Record<string, Row[]>
  /** Unique keys per table, checked on insert and upsert. */
  unique: Record<string, string[][]>
  selectOverride: Record<string, (filters: { column: string; value: unknown }[]) => unknown>
  calls: { table: string; op: string; payload?: unknown }[]
  /** Makes one operation fail. `code` is the Postgres or PostgREST error code. */
  failOn: { table: string; op: string; code?: string } | null
}

export function createFakeDb(): FakeDb {
  return { tables: {}, unique: {}, selectOverride: {}, calls: [], failOn: null }
}

let idCounter = 0

export function createFakeClient(db: FakeDb) {
  function from(table: string) {
    let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select'
    let payload: Row | Row[] | undefined
    let onConflict: string | undefined
    let returnRows = false
    let single = false
    let limit: number | null = null
    const filters: Filter[] = []
    const rawFilters: { column: string; value: unknown }[] = []

    const rows = () => (db.tables[table] ??= [])

    function conflicts(candidate: Row, keys: string[][]): Row | undefined {
      return rows().find((row) =>
        keys.some((key) => key.every((col) => row[col] === candidate[col])),
      )
    }

    function run(): { data: unknown; error: { message: string; code?: string } | null } {
      db.calls.push({ table, op, payload })
      if (db.failOn && db.failOn.table === table && db.failOn.op === op) {
        return { data: null, error: { message: `${table} ${op} failed`, code: db.failOn.code } }
      }

      if (op === 'select') {
        const override = db.selectOverride[table]
        if (override) return { data: override(rawFilters), error: null }
        let result = rows().filter((row) => filters.every((filter) => filter(row)))
        if (limit !== null) result = result.slice(0, limit)
        return { data: single ? (result[0] ?? null) : result, error: null }
      }

      if (op === 'insert') {
        const list = Array.isArray(payload) ? payload : [payload!]
        const inserted: Row[] = []
        for (const item of list) {
          const row = { id: `id-${++idCounter}`, status: 'applied', ...item }
          if (conflicts(row, db.unique[table] ?? [])) {
            return { data: null, error: { message: 'duplicate key', code: '23505' } }
          }
          rows().push(row)
          inserted.push(row)
        }
        return { data: returnRows ? (single ? inserted[0] : inserted) : null, error: null }
      }

      if (op === 'upsert') {
        const item = payload as Row
        const keys = [onConflict!.split(',')]
        const existing = conflicts(item, keys)
        if (existing) Object.assign(existing, item)
        else rows().push({ id: `id-${++idCounter}`, ...item })
        return { data: null, error: null }
      }

      const matched = rows().filter((row) => filters.every((filter) => filter(row)))
      if (op === 'update') {
        for (const row of matched) Object.assign(row, payload)
      } else {
        db.tables[table] = rows().filter((row) => !matched.includes(row))
      }
      if (!returnRows) return { data: null, error: null }
      if (!single) return { data: matched, error: null }
      // PostgREST answers .single() with PGRST116 when no row comes back
      return matched[0]
        ? { data: matched[0], error: null }
        : { data: null, error: { message: 'no rows', code: 'PGRST116' } }
    }

    const chain: Record<string, unknown> = {
      select: () => {
        if (op === 'select') return chain
        returnRows = true
        return chain
      },
      insert: (value: Row | Row[]) => {
        op = 'insert'
        payload = value
        return chain
      },
      update: (value: Row) => {
        op = 'update'
        payload = value
        return chain
      },
      upsert: (value: Row, options: { onConflict: string }) => {
        op = 'upsert'
        payload = value
        onConflict = options.onConflict
        return chain
      },
      delete: () => {
        op = 'delete'
        return chain
      },
      eq: (column: string, value: unknown) => {
        rawFilters.push({ column, value })
        filters.push((row) => row[column] === value)
        return chain
      },
      neq: (column: string, value: unknown) => {
        filters.push((row) => row[column] !== value)
        return chain
      },
      in: (column: string, values: unknown[]) => {
        filters.push((row) => values.includes(row[column]))
        return chain
      },
      gt: (column: string, value: number) => {
        filters.push((row) => (row[column] as number) > value)
        return chain
      },
      limit: (value: number) => {
        limit = value
        return chain
      },
      order: () => chain,
      single: () => {
        single = true
        return chain
      },
      maybeSingle: () => {
        single = true
        return chain
      },
      then: (resolve: (value: unknown) => void) => resolve(run()),
    }
    return chain
  }

  return { from }
}
