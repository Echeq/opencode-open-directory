import { Plugin } from "@opencode/plugin/tui"
import { openDirectory, resolveTarget } from "./reveal.js"

export default Plugin.define({
  id: "open-directory",
  setup(context) {
    context.keymap.layer(() => ({
      mode: "global",
      priority: 10,
      commands: [
        {
          id: "open-directory.reveal",
          title: "Reveal project folder in file manager",
          group: "Project",
          palette: true,
          slash: {
            name: "reveal",
            arguments: true,
          },
          enabled: () => true,
          run: async (input: string | undefined) => {
            let target = process.cwd()
            try {
              const base =
                (context.location ?? context.data.location.default())?.directory ?? process.cwd()
              target = resolveTarget(input, base)

              const result = await openDirectory(target)
              const variant = result.ok ? "success" : result.kind === "fallback" ? "warning" : "error"
              context.ui.toast.show({
                title: "Open directory",
                message: result.message,
                variant,
              })
            } catch (error) {
              const reason = error instanceof Error ? error.message : String(error)
              context.ui.toast.show({
                title: "Open directory",
                message: `Could not open ${target}: ${reason}`,
                variant: "error",
              })
            }
          },
        },
      ],
    }))
  },
})
