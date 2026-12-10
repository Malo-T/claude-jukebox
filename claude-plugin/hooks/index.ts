import type { Register } from 'claude-code'

import { registerBand, watch } from './band'
import { addDzCommand, registerDz } from './dz'

// One session.start for the module: the validator refuses two without a matcher.
export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    await addDzCommand($)
    const started = await next(e)
    watch($)
    return started
  })
  registerDz(on)
  registerBand(on, options)
}
