// The mod runtime provides timers, but the generated types set no DOM/node lib.
declare function setTimeout(fn: () => void, ms: number): unknown
declare function setInterval(fn: () => void, ms: number): unknown
declare function clearInterval(id: unknown): void
