/** Plain-language message for the step a video is on, shown on the Review tab. */
const NOTES: Record<string, string> = {
  picture: 'Step 1 of 3: creating the pictures for each scene.',
  clips: 'Step 2 of 3: turning the pictures into video clips. This is the longest step.',
  render: 'Step 3 of 3: adding the voice, music and subtitles.',
}

export function progressNote(step: string): string {
  return NOTES[step] ?? 'The tool is working on this video.'
}
