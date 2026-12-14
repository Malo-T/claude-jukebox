import type { EngineInterface, RenderChildren } from 'claude-code'

import { line, styleOf } from './separators'
import type { NameAlign, Placement, Separator } from './separators'

// Theme colour of the tinted band: a key follows the person's theme.
const TINT = 'subtle'
const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' } as const

type Ui = Pick<ReturnType<EngineInterface['ui']['resolve']>, 'Box' | 'Text'>
export type SeparatorOptions = {
  separator: Separator
  // The width the player takes, separator included.
  columns: number
  // The player's name, when the user asked for it, and where it goes.
  name?: string
  align: NameAlign
  // Where the player sits in the band, which an open frame follows.
  placement: Placement
}

// The player's row, set apart from the conversation above it. The band and the settings preview draw here.
export function withSeparator(ui: Ui, { separator, columns, name, align, placement }: SeparatorOptions, row: RenderChildren) {
  const { Box, Text } = ui
  const spec = styleOf(separator, placement)
  const shown = align === 'none' ? undefined : name
  const content = <Box key="row" gap={1}>{row}</Box>

  if ('frame' in spec) {
    const f = spec.frame
    const side = (key: string) => <Text key={key} dimColor>{f.v}</Text>
    return (
      <Box width={columns} flexShrink={1} minWidth={0} flexDirection="column">
        <Text key="top" dimColor wrap="truncate-end">{line(f.left ? f.tl : '', f.h, f.right ? f.tr : '', columns, shown, align)}</Text>
        <Box key="mid" gap={1}>
          {f.left && side('left')}
          <Box key="row" flexGrow={1} flexShrink={1} minWidth={0} gap={1}>{row}</Box>
          {f.right && side('right')}
        </Box>
        {f.bottom && <Text key="bottom" dimColor wrap="truncate-end">{line(f.bl, f.h, f.br, columns)}</Text>}
      </Box>
    )
  }
  if ('rule' in spec) {
    return (
      <Box width={columns} flexShrink={1} minWidth={0} flexDirection="column">
        <Text key="rule" dimColor wrap="truncate-end">{line('', spec.rule, '', columns, shown, align)}</Text>
        {content}
      </Box>
    )
  }

  // `space` and `tint` have no line: a blank row above, which the name takes when there is one.
  const nameRow = shown && (
    <Box key="name" justifyContent={JUSTIFY[align === 'none' ? 'left' : align]}>
      <Text dimColor wrap="truncate-end">{shown}</Text>
    </Box>
  )
  if ('tint' in spec) {
    return (
      <Box width={columns} flexShrink={1} minWidth={0} flexDirection="column">
        {nameRow || <Text key="gap"> </Text>}
        <Box key="tint" backgroundColor={TINT} paddingX={1}>
          {content}
        </Box>
      </Box>
    )
  }
  return (
    <Box width={columns} flexShrink={1} minWidth={0} flexDirection="column">
      {nameRow || <Text key="gap"> </Text>}
      {content}
    </Box>
  )
}
