import { describe, expect, it } from "vite-plus/test";

import { resolveWizardNavigation, setLiteLLMLauncher } from "./AddProviderInstanceDialog.logic";

describe("resolveWizardNavigation", () => {
  const invalidId = { instanceIdError: "Instance ID is required." };

  // regression: #2813 the wizard advanced past an invalid instance id
  it("blocks Next from Identity to Config while the instance id is invalid", () => {
    expect(resolveWizardNavigation(1, 2, 3, invalidId)).toEqual({
      kind: "blocked",
      step: 1,
      error: "Instance ID is required.",
    });
  });
});

describe("LiteLLM launcher identity", () => {
  it("swaps the suggested label with the launcher but keeps a typed label", () => {
    const draft = { label: "Claude", accentColor: "", instanceIdOverride: null };
    const on = setLiteLLMLauncher(draft, "Claude", true);
    expect([on.label, on.liteLLM]).toEqual(["LiteLLM Claude", true]);
    expect(setLiteLLMLauncher(on, "Claude", false).label).toBe("Claude");
    expect(setLiteLLMLauncher({ ...draft, label: "Work" }, "Claude", true).label).toBe("Work");
  });
});
