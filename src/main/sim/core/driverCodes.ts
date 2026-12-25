// 3-letter driver codes like on TV ("VER", "HAM"). Unique within the session and stable:
// a driver keeps the code once assigned, also when others join later.

const codeByKey = new Map<string, string>()

function letters(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase()
}

// Preferred codes first: last name, first letter of first name + last name, whole name.
function candidates(name: string): string[] {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = letters(parts[0] ?? '')
  const last = letters(parts.length > 1 ? parts[parts.length - 1] : '')
  const all = letters(name)
  const list: string[] = []
  if (last.length >= 3) list.push(last.slice(0, 3))
  if (first && last.length >= 2) list.push(first[0] + last.slice(0, 2))
  if (all.length >= 3) list.push(all.slice(0, 3))
  list.push((all + 'XXX').slice(0, 3))
  return list
}

export interface CodeRequest {
  carIdx: number
  name: string
}

export function assignDriverCodes(requests: CodeRequest[]): Map<number, string> {
  const result = new Map<number, string>()
  const used = new Set<string>()
  const keyOf = (request: CodeRequest) => `${request.carIdx}:${request.name}`
  const activeKeys = new Set(requests.map(keyOf))

  for (const key of [...codeByKey.keys()]) if (!activeKeys.has(key)) codeByKey.delete(key)

  const pending: CodeRequest[] = []
  for (const request of requests) {
    const code = codeByKey.get(keyOf(request))
    if (code && !used.has(code)) {
      used.add(code)
      result.set(request.carIdx, code)
    } else {
      pending.push(request)
    }
  }

  // By car, so the codes are the same again after a restart of the app.
  for (const request of pending.sort((a, b) => a.carIdx - b.carIdx)) {
    const options = candidates(request.name)
    let code = options.find((option) => !used.has(option))
    for (let n = 2; !code; n++) {
      const numbered = options[0].slice(0, 2) + n
      if (!used.has(numbered)) code = numbered
    }
    used.add(code)
    codeByKey.set(keyOf(request), code)
    result.set(request.carIdx, code)
  }
  return result
}
