import { test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { EventEmitter } from "node:events"

import {
  detectOpener,
  expandHome,
  openDirectory,
  resolveTarget,
} from "../src/reveal.js"

// Every fixture is derived from the running platform so the suite holds on
// Linux, macOS and Windows. No POSIX literal paths are assumed anywhere.
const BASE = path.resolve(os.tmpdir(), "reveal-test-project")
const HOME = path.resolve(os.tmpdir(), "reveal-test-home")
const SAMPLE = path.resolve(os.tmpdir(), "project")
const SPACED = path.resolve(os.tmpdir(), "my project")
const MISSING = path.resolve(os.tmpdir(), "reveal-test-missing-dir")
const FILE = path.resolve(os.tmpdir(), "reveal-test-file")
const OTHER = path.resolve(os.tmpdir(), "reveal-test-other")
const WSL_DIR = path.resolve(os.tmpdir(), "proj")
const WSL_WINDOWS = "C:\\Users\\me\\proj"

function fakeChild() {
  const child = new EventEmitter()
  child.unrefCalled = false
  child.unref = () => {
    child.unrefCalled = true
  }
  return child
}

function guiDeps({ platform = "linux", env = { DISPLAY: ":0" }, procVersion = "" } = {}) {
  const calls = []
  const child = fakeChild()
  const deps = {
    platform,
    env,
    procVersion,
    exists: () => true,
    stat: () => ({ isDirectory: () => true }),
    spawn: (command, args, options) => {
      calls.push({ command, args, options })
      setImmediate(() => child.emit("spawn"))
      return child
    },
  }
  return { deps, calls, child }
}

async function waitFor(predicate, timeoutMs = 3000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return true
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return false
}

test("expandHome expands ~ and ~/ only", () => {
  assert.equal(expandHome("~", HOME), HOME)
  // expandHome concatenates a literal "/x"; normalize so win32 separators match.
  assert.equal(path.normalize(expandHome("~/x", HOME)), path.resolve(HOME, "x"))
  assert.equal(expandHome("src", HOME), "src")
  assert.equal(expandHome("~user/x", HOME), "~user/x")
})

test("resolveTarget: empty input resolves to the base directory", () => {
  assert.equal(resolveTarget("", BASE, HOME), path.resolve(BASE))
  assert.equal(resolveTarget("   ", BASE, HOME), path.resolve(BASE))
  assert.equal(resolveTarget(undefined, BASE, HOME), path.resolve(BASE))
})

test("resolveTarget: relative paths resolve under the base", () => {
  assert.equal(resolveTarget("src", BASE, HOME), path.resolve(BASE, "src"))
  assert.equal(resolveTarget("./src/../test", BASE, HOME), path.resolve(BASE, "test"))
})

test("resolveTarget: absolute paths are preserved", () => {
  assert.equal(resolveTarget(OTHER, BASE, HOME), path.resolve(OTHER))
})

test("resolveTarget: ~ and ~/x are expanded", () => {
  assert.equal(resolveTarget("~", BASE, HOME), path.resolve(HOME))
  assert.equal(resolveTarget("~/x", BASE, HOME), path.resolve(HOME, "x"))
})

test("resolveTarget: surrounding whitespace is trimmed", () => {
  assert.equal(resolveTarget("  src  ", BASE, HOME), path.resolve(BASE, "src"))
  assert.equal(resolveTarget("  ~/x  ", BASE, HOME), path.resolve(HOME, "x"))
})

test("detectOpener: darwin uses open", async () => {
  const opener = await detectOpener({ platform: "darwin", env: {}, directory: SAMPLE })
  assert.deepEqual(opener, { kind: "gui", command: "open", args: [SAMPLE] })
})

test("detectOpener: win32 uses explorer.exe", async () => {
  const opener = await detectOpener({ platform: "win32", env: {}, directory: SAMPLE })
  assert.deepEqual(opener, { kind: "gui", command: "explorer.exe", args: [SAMPLE] })
})

test("detectOpener: linux with DISPLAY uses xdg-open", async () => {
  const opener = await detectOpener({
    platform: "linux",
    env: { DISPLAY: ":0" },
    procVersion: "Linux version 6.1",
    directory: SAMPLE,
  })
  assert.deepEqual(opener, { kind: "gui", command: "xdg-open", args: [SAMPLE] })
})

test("detectOpener: linux with only WAYLAND_DISPLAY uses xdg-open", async () => {
  const opener = await detectOpener({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-0" },
    procVersion: "Linux version 6.1",
    directory: SAMPLE,
  })
  assert.deepEqual(opener, { kind: "gui", command: "xdg-open", args: [SAMPLE] })
})

test("detectOpener: linux with no display falls back", async () => {
  const opener = await detectOpener({
    platform: "linux",
    env: {},
    procVersion: "Linux version 6.1",
    directory: SAMPLE,
  })
  assert.deepEqual(opener, { kind: "fallback", reason: "no-gui" })
})

test("detectOpener: WSL uses explorer.exe with a converted path", async () => {
  const opener = await detectOpener({
    platform: "linux",
    env: {},
    procVersion: "Linux version 5.15.0-1-Microsoft-standard-WSL2",
    directory: WSL_DIR,
    toWindowsPath: async () => WSL_WINDOWS,
  })
  assert.deepEqual(opener, {
    kind: "gui",
    command: "explorer.exe",
    args: [WSL_WINDOWS],
  })
})

test("detectOpener: WSL conversion failure falls back", async () => {
  const opener = await detectOpener({
    platform: "linux",
    env: {},
    procVersion: "microsoft standard",
    directory: WSL_DIR,
    toWindowsPath: async () => {
      throw new Error("no wslpath")
    },
  })
  assert.deepEqual(opener, { kind: "fallback", reason: "wsl-path-unavailable" })
})

test("detectOpener: unsupported platform falls back", async () => {
  const opener = await detectOpener({ platform: "aix", env: {}, directory: SAMPLE })
  assert.deepEqual(opener, { kind: "fallback", reason: "unsupported-platform" })
})

test("openDirectory: a path with spaces stays one spawn argument", async () => {
  const { deps, calls } = guiDeps({ platform: "darwin", env: {} })
  const result = await openDirectory(SPACED, deps)
  assert.equal(result.ok, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].command, "open")
  assert.equal(calls[0].args.length, 1)
  assert.equal(calls[0].args[0], SPACED)
})

test("openDirectory: missing directory is an error and does not spawn", async () => {
  let spawned = false
  const result = await openDirectory(MISSING, {
    platform: "darwin",
    env: {},
    exists: () => false,
    spawn: () => {
      spawned = true
      return fakeChild()
    },
  })
  assert.equal(result.ok, false)
  assert.equal(result.kind, "error")
  assert.ok(result.message.includes(MISSING))
  assert.equal(spawned, false)
})

test("openDirectory: a file (not a directory) is an error", async () => {
  const result = await openDirectory(FILE, {
    platform: "darwin",
    env: {},
    exists: () => true,
    stat: () => ({ isDirectory: () => false }),
    spawn: () => assert.fail("must not spawn"),
  })
  assert.equal(result.ok, false)
  assert.equal(result.kind, "error")
})

test("openDirectory: GUI case spawns detached, resolves opened and unrefs", async () => {
  const { deps, calls, child } = guiDeps({ platform: "linux", env: { DISPLAY: ":0" } })
  const result = await openDirectory(SAMPLE, deps)
  assert.equal(result.ok, true)
  assert.equal(result.kind, "opened")
  assert.equal(result.message, `Opening ${SAMPLE}`)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].command, "xdg-open")
  assert.equal(calls[0].options.detached, true)
  assert.equal(calls[0].options.stdio, "ignore")
  assert.equal(calls[0].options.windowsHide, true)
  assert.equal("shell" in calls[0].options, false)
  assert.equal(child.unrefCalled, true)
})

test("openDirectory: spawn error event resolves as fallback", async () => {
  const child = fakeChild()
  let spawned = 0
  const deps = {
    platform: "darwin",
    env: {},
    exists: () => true,
    stat: () => ({ isDirectory: () => true }),
    spawn: () => {
      spawned += 1
      setImmediate(() => child.emit("error", new Error("ENOENT")))
      return child
    },
  }
  const result = await openDirectory(SAMPLE, deps)
  assert.equal(spawned, 1)
  assert.equal(result.ok, false)
  assert.equal(result.kind, "fallback")
  assert.match(result.message, /ENOENT/)
})

test("openDirectory: headless linux does not spawn and falls back", async () => {
  let spawned = false
  const result = await openDirectory(SAMPLE, {
    platform: "linux",
    env: {},
    procVersion: "Linux version 6.1",
    exists: () => true,
    stat: () => ({ isDirectory: () => true }),
    spawn: () => {
      spawned = true
      return fakeChild()
    },
  })
  assert.equal(spawned, false)
  assert.equal(result.ok, false)
  assert.equal(result.kind, "fallback")
  assert.ok(result.message.includes(SAMPLE))
})

test(
  "integration: real spawn invokes the xdg-open on PATH with the exact path",
  { skip: process.platform !== "linux" },
  async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "open-directory-"))
    const binDir = path.join(root, "bin")
    const projectDir = path.join(root, "my project")
    const logFile = path.join(root, "log.txt")
    const countFile = path.join(root, "count.txt")
    fs.mkdirSync(binDir, { recursive: true })
    fs.mkdirSync(projectDir, { recursive: true })

    const script = path.join(binDir, "xdg-open")
    fs.writeFileSync(
      script,
      '#!/bin/sh\nprintf \'%s\\n\' "$1" >> "$REVEAL_TEST_LOG"\nprintf \'%s\\n\' "$#" >> "$REVEAL_TEST_COUNT"\n',
      { mode: 0o755 },
    )

    const previous = {
      PATH: process.env.PATH,
      DISPLAY: process.env.DISPLAY,
      REVEAL_TEST_LOG: process.env.REVEAL_TEST_LOG,
      REVEAL_TEST_COUNT: process.env.REVEAL_TEST_COUNT,
    }
    process.env.PATH = `${binDir}${path.delimiter}${previous.PATH ?? ""}`
    process.env.DISPLAY = ":0"
    process.env.REVEAL_TEST_LOG = logFile
    process.env.REVEAL_TEST_COUNT = countFile

    try {
      const result = await openDirectory(projectDir, {
        platform: "linux",
        procVersion: "Linux version 6.1",
      })
      assert.equal(result.ok, true)
      assert.equal(result.kind, "opened")

      const appeared = await waitFor(() => fs.existsSync(logFile) && fs.existsSync(countFile))
      assert.equal(appeared, true, "the fake xdg-open did not run")

      const received = fs.readFileSync(logFile, "utf8").trimEnd()
      const count = fs.readFileSync(countFile, "utf8").trimEnd()
      assert.equal(received, projectDir)
      assert.equal(count, "1")
    } finally {
      process.env.PATH = previous.PATH
      if (previous.DISPLAY === undefined) delete process.env.DISPLAY
      else process.env.DISPLAY = previous.DISPLAY
      if (previous.REVEAL_TEST_LOG === undefined) delete process.env.REVEAL_TEST_LOG
      else process.env.REVEAL_TEST_LOG = previous.REVEAL_TEST_LOG
      if (previous.REVEAL_TEST_COUNT === undefined) delete process.env.REVEAL_TEST_COUNT
      else process.env.REVEAL_TEST_COUNT = previous.REVEAL_TEST_COUNT
      fs.rmSync(root, { recursive: true, force: true })
    }
  },
)
