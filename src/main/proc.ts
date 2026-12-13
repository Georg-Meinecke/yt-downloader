import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process'

/**
 * Helfer für externe Prozesse (yt-dlp, ffmpeg).
 *
 * Windows: Kein Konsolenfenster. Unix: Der Prozess wird zum Führer einer
 * eigenen Prozessgruppe, damit `killTree` auch die von yt-dlp/ffmpeg
 * gestarteten Kindprozesse beendet.
 */

const IS_WINDOWS = process.platform === 'win32'

export function spawnTool (
  command: string,
  args: string[],
  options: SpawnOptions = {}
): ChildProcess {
  return spawn(command, args, {
    windowsHide: true,
    detached: !IS_WINDOWS,
    ...options
  })
}

/** Beendet einen Prozess inklusive aller Kindprozesse. */
export function killTree (pid: number): void {
  if (IS_WINDOWS) {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
    return
  }
  // Negativ-PID = ganze Prozessgruppe (nur möglich, wenn detached gestartet).
  try {
    process.kill(-pid, 'SIGKILL')
  } catch {
    /* Gruppe ist schon weg */
  }
  try {
    process.kill(pid, 'SIGKILL')
  } catch {
    /* Prozess ist schon weg */
  }
}
