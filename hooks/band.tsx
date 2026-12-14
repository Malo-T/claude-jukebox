import type { On, PluginOptions } from 'claude-code'

import { renderDesktop } from './band.desktop'
import { renderTerminal } from './band.terminal'
import { configure, readNow, refresh, resolve, retryWhenEmpty, selectIcon, watch } from './player'
import type { Placement } from './player'
import { NAMES, SEPARATORS } from './separators'
import type { NameAlign, Separator } from './separators'
import { DEFAULT_ICON, ICONS } from './visualizer'

// The player's state lives in player.ts; the rest of the plugin keeps importing it from here.
export { JUSTIFY, refresh, refreshUntilShown, resolve, selectedIcon, watch } from './player'
export type { Placement, Resolved } from './player'

export function registerBand(on: On, options: PluginOptions): void {
  // The plugin options are the defaults: a pick of `/zik config` (track.band) wins over each of them.
  const placement = (['left', 'center', 'right'].includes(String(options.placement)) ? options.placement : 'right') as Placement
  const supportedOnly = options.players === 'supported'
  configure({
    supportedOnly,
    defaults: {
      icon: String(options.icon) in ICONS ? String(options.icon) : DEFAULT_ICON,
      width: Math.max(20, Number(options.width) || 50),
      placement,
      buttonsLeft: options.buttons !== 'right',
      players: supportedOnly ? 'supported' : 'all',
      separator: (SEPARATORS.includes(String(options.separator) as Separator) ? options.separator : 'open') as Separator,
      name: (NAMES.includes(String(options.separatorName) as NameAlign) ? options.separatorName : 'center') as NameAlign,
    },
  })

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
    const layout = resolve(track.band)
    selectIcon(layout.icon)
    // Only Claude Desktop gets the SVG band; the terminal, VS Code and mobile keep the text one.
    return e.surface === 'desktop' ? renderDesktop($, e, track, layout) : renderTerminal($, e, track, layout)
  })
}
