import fs from "node:fs"
import path from "node:path"
import { spawn as nodeSpawn } from "node:child_process"

/**
 * Expand a leading "~" or "~/" using the provided home directory.
 * Any other form (for example "~user") is returned unchanged.
 *
 * @param {string} input
 * @param {string} [home]
 * @returns {string}
 */
export function expandHome(input, home = process.env.HOME ?? "") {
  const value = String(input ?? "")
  if (value === "~") return home
  if (value.startsWith("~/")) return home + value.slice(1)
  return value
}

/**
 * Resolve a user-supplied target against the session base directory.
 * An empty input resolves to the base directory.
 *
 * @param {string | undefined | null} input
 * @param {string} baseDir
 * @param {string} [home]
 * @returns {string} absolute path
 */
export function resolveTarget(input, baseDir, home = process.env.HOME ?? "") {
  const trimmed = String(input ?? "").trim()
  if (trimmed === "") return path.resolve(baseDir)
  return path.resolve(baseDir, expandHome(trimmed, home))
}

/**
 * Convert a WSL path to a Windows path using wslpath.
 *
 * @param {string} directory
 * @returns {Promise<string>}
 */
export function toWindowsPath(directory) {
  return new Promise((resolve, reject) => {
    let child
    try {
      child = nodeSpawn("wslpath", ["-w", directory], {
        stdio: ["ignore", "pipe", "ignore"],
        windowsHide: true,
      })
    } catch (error) {
      reject(error)
      return
    }

    let output = ""
    child.stdout?.on("data", (chunk) => {
      output += String(chunk)
    })
    child.on("error", reject)
    child.on("close", (code) => {
      const value = output.trim()
      if (code === 0 && value) resolve(value)
      else reject(new Error("wslpath failed"))
    })
  })
}

/**
 * Pick the platform-appropriate opener.
 *
 * @param {{
 *   platform?: NodeJS.Platform | string,
 *   env?: Record<string, string | undefined>,
 *   procVersion?: string,
 *   directory: string,
 *   toWindowsPath?: (directory: string) => Promise<string>,
 * }} options
 * @returns {Promise<{ kind: "gui", command: string, args: string[] } | { kind: "fallback", reason: string }>}
 */
export async function detectOpener({
  platform = process.platform,
  env = process.env,
  procVersion = "",
  directory,
  toWindowsPath: convert = toWindowsPath,
} = {}) {
  if (platform === "darwin") {
    return { kind: "gui", command: "open", args: [directory] }
  }

  if (platform === "win32") {
    return { kind: "gui", command: "explorer.exe", args: [directory] }
  }

  if (platform === "linux") {
    const isWsl = String(procVersion).toLowerCase().includes("microsoft")
    if (isWsl) {
      try {
        const windowsPath = await convert(directory)
        if (!windowsPath) return { kind: "fallback", reason: "wsl-path-unavailable" }
        return { kind: "gui", command: "explorer.exe", args: [windowsPath] }
      } catch {
        return { kind: "fallback", reason: "wsl-path-unavailable" }
      }
    }

    if (!env.DISPLAY && !env.WAYLAND_DISPLAY) {
      return { kind: "fallback", reason: "no-gui" }
    }
    return { kind: "gui", command: "xdg-open", args: [directory] }
  }

  return { kind: "fallback", reason: "unsupported-platform" }
}

/** @param {string} directory */
export function openedMessage(directory) {
  return `Opening ${directory}`
}

/** @param {string} directory */
export function fallbackMessage(directory) {
  return `No GUI available. Project folder: ${directory}`
}

/**
 * @param {string} directory
 * @param {string} reason
 */
export function errorMessage(directory, reason) {
  return `Could not open ${directory}: ${reason}`
}

function readProcVersion() {
  try {
    return fs.readFileSync("/proc/version", "utf8")
  } catch {
    return ""
  }
}

function reasonOf(error) {
  if (error && typeof error === "object" && "message" in error) return String(error.message)
  return String(error)
}

/**
 * Open a directory in the OS file manager. Never rejects and never blocks
 * the caller while the opener runs.
 *
 * @param {string} directory
 * @param {{
 *   spawn?: typeof nodeSpawn,
 *   exists?: (path: string) => boolean,
 *   stat?: (path: string) => { isDirectory: () => boolean },
 *   platform?: NodeJS.Platform | string,
 *   env?: Record<string, string | undefined>,
 *   procVersion?: string,
 *   toWindowsPath?: (directory: string) => Promise<string>,
 * }} [deps]
 * @returns {Promise<{ ok: boolean, kind: "opened" | "fallback" | "error", message: string }>}
 */
export async function openDirectory(directory, deps = {}) {
  const {
    spawn = nodeSpawn,
    exists = fs.existsSync,
    stat = fs.statSync,
    platform = process.platform,
    env = process.env,
    procVersion = platform === "linux" ? readProcVersion() : "",
    toWindowsPath: convert = toWindowsPath,
  } = deps

  try {
    let present = false
    try {
      present = exists(directory)
    } catch (error) {
      return { ok: false, kind: "error", message: errorMessage(directory, reasonOf(error)) }
    }
    if (!present) {
      return { ok: false, kind: "error", message: errorMessage(directory, "directory does not exist") }
    }

    let isDirectory = false
    try {
      isDirectory = stat(directory).isDirectory()
    } catch (error) {
      return { ok: false, kind: "error", message: errorMessage(directory, reasonOf(error)) }
    }
    if (!isDirectory) {
      return { ok: false, kind: "error", message: errorMessage(directory, "not a directory") }
    }

    const opener = await detectOpener({ platform, env, procVersion, directory, toWindowsPath: convert })
    if (opener.kind === "fallback") {
      return { ok: false, kind: "fallback", message: fallbackMessage(directory) }
    }

    return await new Promise((resolve) => {
      let settled = false
      const settle = (result) => {
        if (settled) return
        settled = true
        resolve(result)
      }

      let child
      try {
        child = spawn(opener.command, opener.args, {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        })
      } catch (error) {
        settle({ ok: false, kind: "fallback", message: errorMessage(directory, reasonOf(error)) })
        return
      }

      child.on("spawn", () => {
        try {
          child.unref()
        } catch {
          // unref is best effort; the opener already started.
        }
        settle({ ok: true, kind: "opened", message: openedMessage(directory) })
      })

      child.on("error", (error) => {
        settle({ ok: false, kind: "fallback", message: errorMessage(directory, reasonOf(error)) })
      })
    })
  } catch (error) {
    return { ok: false, kind: "error", message: errorMessage(directory, reasonOf(error)) }
  }
}
