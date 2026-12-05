import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface SqlFile {
  name: string;
  sql: string;
}

/** The `.sql` files of a folder, sorted by name; none when the folder does not exist. */
export async function readSqlFiles(dir: string): Promise<SqlFile[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const sqlNames = names.filter((name) => name.endsWith('.sql')).sort();
  return Promise.all(
    sqlNames.map(async (name) => ({ name, sql: await readFile(join(dir, name), 'utf8') })),
  );
}
