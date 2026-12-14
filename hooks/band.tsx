import type { On, PluginOptions } from 'claude-code'

import { renderDesktop } from './band.desktop'
import { renderTerminal } from './band.terminal'
import { configure, readNow, refresh, retryWhenEmpty, selectIcon, watch } from './player'
import type { Placement } from './player'
import { DEFAULT_ICON, ICONS } from './visualizer'

// The player's state lives in player.ts; the rest of the plugin keeps importing it from here.
export { refresh, refreshUntilShown, selectedIcon, watch } from './player'

export function registerBand(on: On, options: PluginOptions): void {
  const placement = (['left', 'center', 'right'].includes(String(options.placement)) ? options.placement : 'right') as Placement
  // The plugin options are the defaults: a pick of `/zik config` (track.band) wins over each of them.
  const optionIcon = String(options.icon) in ICONS ? String(options.icon) : DEFAULT_ICON
  const optionLayout = { placement, buttonsLeft: options.buttons !== 'right', width: Math.max(20, Number(options.width) || 50) }
  configure({ supportedOnly: options.players === 'supported', icon: optionIcon })

  // session.start is not raised again after a hot reload or when busctl dies.
  // It also picks up a `zik player use`, `zik hide` or `zik show` typed in a terminal.
  on('prompt.submit', async ($, e, next) => {
    watch($)
    refresh($)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const track = await readNow($)
    if (track === null) {
      retryWhenEmpty($)
      return next(e)
    }
    if (e.props.hasSurvey) return next(e)
    const picked = track.band ?? {}
    const layout = {
      placement: picked.placement ?? optionLayout.placement,
      buttonsLeft: picked.buttons ? picked.buttons === 'left' : optionLayout.buttonsLeft,
      width: Math.max(20, picked.width ?? optionLayout.width),
    }
    selectIcon(picked.icon && picked.icon in ICONS ? picked.icon : optionIcon)
    // Only Claude Desktop gets the SVG band; the terminal, VS Code and mobile keep the text one.
    return e.surface === 'desktop' ? renderDesktop($, e, track, layout) : renderTerminal($, e, track, layout)
  })
}
