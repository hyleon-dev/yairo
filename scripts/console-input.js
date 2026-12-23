// Console input for the local recording tools.
// A real console (TTY) delivers UTF-8. A piped input (e.g. an IDE run window) can deliver
// the Windows code page instead, then umlauts in notes break. Fallback is Windows-1252.
const { Transform } = require('node:stream')

function decodeConsoleText(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    return new TextDecoder('windows-1252').decode(buf)
  }
}

function consoleInput() {
  if (process.stdin.isTTY) return process.stdin
  return process.stdin.pipe(
    new Transform({
      transform(chunk, _encoding, callback) {
        callback(null, decodeConsoleText(chunk))
      }
    })
  )
}

module.exports = { consoleInput, decodeConsoleText }
