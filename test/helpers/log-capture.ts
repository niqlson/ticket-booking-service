import { Writable } from 'node:stream';

export type LogLine = Record<string, unknown> & { msg?: string; processId?: string };

/** Collects the JSON lines pino writes, so a test can read them back. */
export class LogCapture {
  private readonly chunks: string[] = [];

  readonly stream = new Writable({
    write: (chunk: Buffer, _encoding, callback) => {
      this.chunks.push(chunk.toString());
      callback();
    },
  });

  lines(): LogLine[] {
    return this.chunks
      .join('')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as LogLine);
  }

  clear(): void {
    this.chunks.length = 0;
  }
}
