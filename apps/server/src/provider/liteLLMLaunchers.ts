import type { ClaudeSettings, CodexSettings } from "@t3tools/contracts/settings";
import type { LiteLLMLauncherSpec } from "@t3tools/provider-core/server/litellm";
import type { OpenCodeSettings } from "@t3tools/provider-opencode/settings";
import { tokenizeCliArgs } from "@t3tools/shared/cliArgs";
import { codexModelFamily } from "@t3tools/shared/model";
import * as Effect from "effect/Effect";

import { claudeGatewayModelSlug } from "./ClaudeModelCatalog.ts";
import { DEFAULT_CLAUDE_MODEL_CAPABILITIES } from "./ClaudeProvider.ts";
import { resolveCodexLaunchArgs } from "./codexLaunchArgs.ts";

// The LiteLLM shim puts every `-c` at the root, after the gateway provider that
// `lite codex` sets there. A user's own could replace that provider and silently
// bypass the gateway.
const CODEX_CONFIG_FLAG = /^(-c|--config)(=|$)/;

export const LITELLM_CODEX: LiteLLMLauncherSpec<CodexSettings> = {
  harness: "codex",
  configure: (config, launch) =>
    config.setupMode === "managed"
      ? Effect.fail("A T3-managed Codex cannot run through LiteLLM.")
      : tokenizeCliArgs(resolveCodexLaunchArgs(config.launchArgs, launch.environment)).some((arg) =>
            CODEX_CONFIG_FLAG.test(arg),
          )
        ? Effect.fail(
            "Remove -c/--config from Launch arguments and T3CODE_CODEX_LAUNCH_ARGS to run Codex through LiteLLM.",
          )
        : Effect.succeed({
            ...config,
            binaryPath: launch.binaryPath,
            homePath: config.homePath || launch.homeDir,
          }),
  servesModel: (model, requested) => !model.isCustom && codexModelFamily(model.slug) === requested,
};

export const LITELLM_CLAUDE: LiteLLMLauncherSpec<ClaudeSettings> = {
  harness: "claude",
  configure: (config, launch) => Effect.succeed({ ...config, binaryPath: launch.binaryPath }),
  gatewayModelCapabilities: DEFAULT_CLAUDE_MODEL_CAPABILITIES,
  gatewayModelSlug: claudeGatewayModelSlug,
};

const OPENCODE_GATEWAY_PREFIX = "litellm/";

export const LITELLM_OPENCODE: LiteLLMLauncherSpec<OpenCodeSettings> = {
  harness: "opencode",
  configure: (config, launch) =>
    config.serverUrl
      ? Effect.fail("Clear Server URL: LiteLLM can only route an OpenCode server T3 starts.")
      : Effect.succeed({ ...config, binaryPath: launch.binaryPath }),
  // `lite opencode` adds the gateway as the `litellm` provider; other providers stay direct.
  listedModelGatewayId: (slug) =>
    slug.startsWith(OPENCODE_GATEWAY_PREFIX)
      ? slug.slice(OPENCODE_GATEWAY_PREFIX.length)
      : undefined,
};
