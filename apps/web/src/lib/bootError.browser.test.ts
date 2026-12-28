import type { DesktopBridge } from "@t3tools/contracts/ipc";
import { expect, it, vi } from "vite-plus/test";

import { showBootError } from "./bootError";

it("links a failed desktop start to this fork's download and bug tracker", () => {
  const bootShell = document.createElement("div");
  bootShell.id = "boot-shell";
  document.body.append(bootShell);
  using _bootShell = { [Symbol.dispose]: () => bootShell.remove() };
  vi.stubGlobal("desktopBridge", {
    cliCommand: { getState: () => new Promise(() => {}) },
  } as unknown as DesktopBridge);
  using _bridge = { [Symbol.dispose]: () => vi.unstubAllGlobals() };
  using _log = vi.spyOn(console, "error").mockReturnValue(undefined);
  using _warn = vi.spyOn(console, "warn").mockReturnValue(undefined);

  showBootError(new Error("main chunk failed"));

  const links = Array.from(bootShell.querySelectorAll("a"), (link) => link.href.split("?")[0]);
  expect(links).toEqual([
    "https://github.com/HYRMedia-LLC/t3code/releases/latest",
    "https://github.com/HYRMedia-LLC/t3code/issues/new",
  ]);
});
