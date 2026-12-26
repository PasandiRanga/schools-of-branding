import { MIGRATIONS } from "./schema.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
type Run = (text: string, params?: unknown[]) => Promise<Row[]>;

const store = globalThis as unknown as { __sobDb?: Promise<Run> };
export const isLocalDb = () => !process.env.DATABASE_URL;

async function connect(): Promise<Run> {
  const url = process.env.DATABASE_URL;
  let run: Run;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    run = (t, p = []) => sql.query(t, p as never[]) as Promise<Row[]>;
  } else {
    if (process.env.VERCEL) throw new Error("DATABASE_URL is missing. Add your Neon connection string in Vercel.");
    // No Neon address yet: use a private Postgres inside this project folder (.data), for trying things out.
    const lib = "@electric-sql/pglite";
    const { PGlite } = await import(/* @vite-ignore */ lib);
    const dir = process.env.LOCAL_DB_DIR || "./.data/pg";
    if (!dir.includes("://")) await (await import("node:fs/promises")).mkdir(dir, { recursive: true });
    const pg = await PGlite.create(dir);
    run = async (t, p = []) => (await pg.query(t, p)).rows as Row[];
  }
  await migrate(run);
  return run;
}

async function migrate(run: Run) {
  await run(`create table if not exists schema_version (version int primary key, step int not null default 0)`);
  for (let v = 0; v < MIGRATIONS.length; v++) {
    const [row] = await run(`select step from schema_version where version = $1`, [v]);
    for (let s = row?.step ?? 0; s < MIGRATIONS[v].length; s++) {
      try {
        await run(MIGRATIONS[v][s]);
      } catch (e) {
        // Two servers starting together may both try; "already exists" means the other one did it.
        if (!/already exists/i.test((e as Error).message)) throw e;
      }
      await run(
        `insert into schema_version (version, step) values ($1, $2)
         on conflict (version) do update set step = greatest(schema_version.step, excluded.step)`,
        [v, s + 1],
      );
    }
  }
}

export async function q(text: string, params: unknown[] = []): Promise<Row[]> {
  store.__sobDb ??= connect().catch((e) => {
    store.__sobDb = undefined; // try again on the next request
    throw e;
  });
  return (await store.__sobDb)(text, params);
}
export const one = async (text: string, params: unknown[] = []): Promise<Row | undefined> => (await q(text, params))[0];
