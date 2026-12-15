import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { PROVIDERS, type ProviderId } from "./ai_providers";
import { decrypt } from "./ai_crypto";

// App-funded use is explicitly granted to verified Convex identities, never inferred
// from a missing encryption key or a failed credential lookup.
export function getAppLevelKey(provider: ProviderId, identity: string | undefined): string | null {
  const allowed = process.env.POLIS_FUNDED_IDENTITIES?.split(",").map(item => item.trim());
  if (!identity || !allowed?.includes(identity) || provider !== getDefaultProvider().provider) return null;
  const envMap: Record<ProviderId, string> = {
    zai: "ZAI_API_KEY",
    gemini: "GEMINI_API_KEY",
  };
  return process.env[envMap[provider]] || null;
}

export function getDefaultProvider(): { provider: ProviderId; model: string } {
  const configuredProvider = process.env.AI_PROVIDER;
  const provider: ProviderId =
    configuredProvider === "gemini" || configuredProvider === "zai"
      ? configuredProvider
      : "zai";
  const model =
    process.env.AI_MODEL || PROVIDERS[provider]?.defaultModel || "glm-4-air";
  return { provider, model };
}

export async function resolveProviderKey(
  ctx: ActionCtx,
  tokenIdentifier: string,
  provider: ProviderId = getDefaultProvider().provider,
  requestedModel?: string,
): Promise<{ apiKey: string | null; model: string; provider: ProviderId; saved: boolean }> {
  const defaults = getDefaultProvider();
  const model = defaults.provider === provider ? defaults.model : PROVIDERS[provider].defaultModel;
  const saved = await ctx.runQuery(internal.ai_keys.internalGetEncryptedKey,
    { tokenIdentifier, provider });
  if (!saved) {
    return { apiKey: getAppLevelKey(provider, tokenIdentifier), model, provider, saved: false };
  }
  const secret = process.env.ENCRYPTION_KEY;
  let apiKey: string | null = null;
  if (secret && saved.encryptedKey && saved.status === "connected") {
    try {
      apiKey = await decrypt(saved.encryptedKey, secret);
    } catch {
      // Do not let missing or corrupted user credentials change the payer.
      apiKey = null;
    }
  }
  return { apiKey, provider, model: requestedModel || saved.modelPreference || model, saved: true };
}
