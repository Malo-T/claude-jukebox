import type { On, PluginOptions } from 'claude-code'

import { buttonStyleFor, isGraphical, renderGraphical } from './band.graphical'
import { ACCENTS, DEFAULT_ACCENT, DEFAULT_SIZE, SIZES } from './desktop-icons'
import type { Accent, Size } from './desktop-icons'
import { renderTerminal } from './band.terminal'
import { NEXT_LOOP, configure, readNow, refresh, resolve, retryWhenEmpty, selectIcon, send, setProperty, watch } from './player'
import type { Placement } from './player'
import { NAMES, SEPARATORS } from './separators'
import { toggleConfigPane } from './panel'
import type { TitleMessage } from './title'
import type { Control, TransportMessage } from './transport'
import type { NameAlign, Separator } from './separators'
import { DEFAULT_ICON, ICONS } from './visualizer'

// The player's state lives in player.ts; the rest of the plugin keeps importing it from here.
export { JUSTIFY, refresh, refreshUntilShown, resolve, selectedIcon, watch } from './player'
export type { Placement, Resolved } from './player'

// Keys of the band once it holds the keyboard (ctrl+x tab).
const BAND_KEYS: Record<string, Control> = { space: 'toggle', p: 'prev', n: 'next', s: 'shuffle', r: 'repeat' }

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
      equalizer: options.equalizer !== 'off',
      size: (String(options.size) in SIZES ? options.size : DEFAULT_SIZE) as Size,
      accent: (String(options.accent) in ACCENTS ? options.accent : DEFAULT_ACCENT) as Accent,
    },
  })

  // session.start is not raised again after a hot reload or when busctl dies.
  // It also picks up a `zik player use`, `zik hide` or `zik show` typed in a terminal.
  on('prompt.submit', async ($, e, next) => {
    if (!watch($)) refresh($)
    return next(e)
  })

  // The terminal band's buttons, drawn by hooks/transport.tsx. Direct calls: the loader refuses `$` passed to a function looked up in a table.
  on('ui.message', async ($, e, next) => {
    if (e.element === 'title' && (e.data as TitleMessage | null)?.press === 'title') await toggleConfigPane($)
    const press = e.element === 'transport' ? (e.data as TransportMessage | null)?.press : undefined
    const track = press ? await readNow($) : null
    if (track) {
      switch (press) {
        case 'prev': await send($, track.bus, 'Previous'); break
        case 'toggle': await send($, track.bus, 'PlayPause'); break
        case 'next': await send($, track.bus, 'Next'); break
        case 'shuffle': await setProperty($, t => ({ name: 'Shuffle', value: !t.isShuffled })); break
        case 'repeat': await setProperty($, t => ({ name: 'LoopStatus', value: NEXT_LOOP[t.loop] })); break
      }
    }
    return next(e)
  })

  // ctrl+x tab puts the ring on [+], the band's one Button: these keys reach the transport Client from there.
  // Not awaited: a key the hook leaves unanswered for 50 ms goes on to the host.
  on('ui.key', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.ctrl || e.meta || !(e.key in BAND_KEYS)) return next(e)
    const track = await readNow($)
    if (!track) return next(e)
    switch (BAND_KEYS[e.key]) {
      case 'prev': void send($, track.bus, 'Previous'); break
      case 'toggle': void send($, track.bus, 'PlayPause'); break
      case 'next': void send($, track.bus, 'Next'); break
      case 'shuffle': void setProperty($, t => ({ name: 'Shuffle', value: !t.isShuffled })); break
      case 'repeat': void setProperty($, t => ({ name: 'LoopStatus', value: NEXT_LOOP[t.loop] })); break
    }
    return {}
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
    // Claude Desktop and VS Code get the graphical band; the terminal and mobile keep the text one.
    if (!isGraphical(e)) return renderTerminal($, e, track, layout)
    return renderGraphical($.ui.resolve(e), e.props.bodyColumns, track, layout, {
      press: method => send($, track.bus, method),
      shuffle: () => setProperty($, t => ({ name: 'Shuffle', value: !t.isShuffled })),
      repeat: () => setProperty($, t => ({ name: 'LoopStatus', value: NEXT_LOOP[t.loop] })),
    }, buttonStyleFor(e.surface))
  })
}
