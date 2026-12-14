import type { Register } from 'claude-code'

import { registerAsk } from './ask'
import { registerBand, watch } from './band'
import { registerIconsPane } from './icons'
import { registerConfigPane } from './panel'
import { addZikCommand, registerZik } from './zik'

// One session.start for the module: the validator refuses two without a matcher.
export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    await addZikCommand($)
    const started = await next(e)
    watch($)
    return started
  })
  registerZik(on)
  registerAsk(on)
  registerIconsPane(on)
  registerConfigPane(on)
  registerBand(on, options)
}
