import { describe, expect, test } from 'vitest'
import { buildClipPrompt, buildPicturePrompt } from '@/lib/pipeline/style'

describe('prompts never carry a doubled full stop', () => {
  test.each(['A manager walks past shelves.', 'A manager walks past shelves', 'A manager walks past shelves!  ', 'What happens next?'])(
    'scene text %j',
    (visual) => {
      expect(buildClipPrompt(visual, 0)).not.toMatch(/[.!?]\s*\./)
      expect(buildPicturePrompt(visual)).not.toMatch(/[.!?]\s*\./)
      expect(buildPicturePrompt(visual, 'Same person. ')).not.toMatch(/[.!?]\s*\./)
    },
  )
  test('the scene text itself is kept', () => {
    expect(buildClipPrompt('A manager walks past shelves.', 0)).toMatch(/^A manager walks past shelves\. Camera:/)
    expect(buildPicturePrompt('A manager walks past shelves.')).toMatch(/^A manager walks past shelves\. Photograph/)
  })
})
