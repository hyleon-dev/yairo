const sleepCell = new Int32Array(new SharedArrayBuffer(4))

// Blocks the thread. Main process and sim worker only, the renderers have no SharedArrayBuffer.
export function sleepSync(ms: number): void {
  if (ms > 0) Atomics.wait(sleepCell, 0, 0, ms)
}
