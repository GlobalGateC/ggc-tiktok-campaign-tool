export type DeleteDeps = {
  /** The campaign's name, or null when it does not exist (any more). */
  campaignName(id: string): Promise<string | null>
  /** Jobs of the campaign that are queued or running. */
  activeJobCount(id: string): Promise<number>
  /** Every stored file of the campaign. */
  pathsFor(id: string): Promise<string[]>
  deleteFiles(paths: string[]): Promise<void>
  /** Deletes the campaign row. The database removes its topics, videos and jobs with it. */
  deleteRow(id: string): Promise<void>
}

export type DeleteResult = { ok: true; files: number } | { ok: false; error: string }

/**
 * Deletes a campaign for good. Order matters: the name must match exactly, nothing may be
 * being made, and the files go before the row so a failure never leaves files nobody can find.
 */
export async function runDeleteCampaign(deps: DeleteDeps, id: string, typedName: string): Promise<DeleteResult> {
  const name = await deps.campaignName(id)
  if (name === null) return { ok: false, error: 'Campaign not found.' }
  if (typedName !== name) return { ok: false, error: 'The name you typed does not match. Type it exactly as shown.' }
  if ((await deps.activeJobCount(id)) > 0) return { ok: false, error: 'A video is being made. Try again when it finishes.' }

  let files: number
  try {
    const paths = await deps.pathsFor(id)
    if (paths.length > 0) await deps.deleteFiles(paths)
    files = paths.length
  } catch {
    return { ok: false, error: 'Could not delete the files. The campaign was kept. Try again.' }
  }

  try {
    await deps.deleteRow(id)
  } catch {
    return { ok: false, error: 'Could not delete the campaign. Try again.' }
  }
  return { ok: true, files }
}
