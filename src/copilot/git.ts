// Reads a branch's refs straight from a repo's .git folder (read-only), to tell exactly whether it has unpushed commits.

const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/

async function readText(dir: FileSystemDirectoryHandle, path: string[]): Promise<string | null> {
  try {
    let d = dir
    for (const p of path.slice(0, -1)) d = await d.getDirectoryHandle(p)
    return await (await (await d.getFileHandle(path[path.length - 1])).getFile()).text()
  } catch {
    return null
  }
}

/**
 * The .git folder of the repo at repoPath (a Windows or Unix path), inside whichever chosen folder is the repo or one
 * of its parents. Folders only know their own name, so the path is matched from that name down.
 */
export async function findGitDir(roots: FileSystemDirectoryHandle[], repoPath: string): Promise<FileSystemDirectoryHandle | null> {
  const parts = repoPath.split(/[\\/]+/).filter(Boolean)
  for (const root of roots) {
    const i = parts.map((p) => p.toLowerCase()).lastIndexOf(root.name.toLowerCase())
    if (i < 0) continue
    try {
      let d = root
      for (const p of parts.slice(i + 1)) d = await d.getDirectoryHandle(p)
      return await d.getDirectoryHandle('.git')
    } catch {
      continue
    }
  }
  return null
}

/** A ref's commit from its own file, else from packed-refs. */
export function refSha(loose: string | null, packedRefs: string, ref: string): string | null {
  const own = loose?.trim()
  if (own && SHA.test(own)) return own
  for (const line of packedRefs.split('\n')) {
    const [sha, name] = line.trim().split(' ')
    if (name === ref && SHA.test(sha)) return sha
  }
  return null
}

/**
 * Whether the local branch has commits origin doesn't (including after a rebase), or null if there's no local branch.
 * A local commit that origin's reflog has held before means origin has moved on past it, which isn't unpushed.
 */
export function unpushedFromRefs(local: string | null, remote: string | null, remoteLog: string): boolean | null {
  if (!local) return null
  if (local === remote) return false
  return !remoteLog.split('\n').some((line) => line.split(' ')[1] === local)
}

export async function gitUnpushed(roots: FileSystemDirectoryHandle[], repoPath: string, branch: string): Promise<boolean | null> {
  const git = roots.length && repoPath ? await findGitDir(roots, repoPath) : null
  if (!git) return null
  const parts = branch.split('/')
  const [local, remote, packed, log] = await Promise.all([
    readText(git, ['refs', 'heads', ...parts]),
    readText(git, ['refs', 'remotes', 'origin', ...parts]),
    readText(git, ['packed-refs']),
    readText(git, ['logs', 'refs', 'remotes', 'origin', ...parts]),
  ])
  return unpushedFromRefs(refSha(local, packed ?? '', `refs/heads/${branch}`), refSha(remote, packed ?? '', `refs/remotes/origin/${branch}`), log ?? '')
}
