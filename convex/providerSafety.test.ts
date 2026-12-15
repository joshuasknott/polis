/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test, vi, afterEach } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { validateGeminiKey } from "./ai_gemini";

const modules = import.meta.glob("./**/*.ts");
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

test("an unavailable saved key cannot charge the application", async () => {
  const t = convexTest(schema, modules);
  const who = { tokenIdentifier: "fixture-user", issuer: "https://example.test", subject: "user" };
  const client = t.withIdentity(who);
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  vi.stubEnv("AI_PROVIDER", "gemini").stubEnv("GEMINI_API_KEY", "fixture")
    .stubEnv("POLIS_FUNDED_IDENTITIES", "");
  const input = { provider: "gemini", messages: [{ role: "user", content: "hello" }] };
  expect((await client.action(api.ai.chat, input)).label).toEqual("no-provider");
  vi.stubEnv("POLIS_FUNDED_IDENTITIES", who.tokenIdentifier);
  await t.run(ctx => ctx.db.insert("aiProviderConnections", {
    tokenIdentifier: who.tokenIdentifier, provider: "gemini", status: "connected",
    createdAt: 1, updatedAt: 1, encryptedCredentialRef: "unreadable",
  }));
  for (const key of ["", "invalid"]) {
    vi.stubEnv("ENCRYPTION_KEY", key);
    expect((await client.action(api.ai.chat, input)).label).toEqual("no-provider");
  }
  expect(fetcher).not.toHaveBeenCalled();
});

test("Gemini validation keeps credentials out of URLs and rejects redirects", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", fetcher);
  await validateGeminiKey("fixture-value");
  const [url, init] = fetcher.mock.calls[0];
  expect(url).not.toContain("fixture-value");
  expect(init.headers["x-goog-api-key"]).toBe("fixture-value");
  expect(init.redirect).toBe("error");
});
