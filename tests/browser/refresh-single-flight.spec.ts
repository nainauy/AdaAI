import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

const email = () => `single-flight+${randomUUID()}@example.test`;
const password = "Single-flight-QA-123!";

function markEmailVerifiedForE2E(address: string) {
  const escaped = address.replace(/'/g, "''");
  execFileSync("docker", [
    "compose", "-f", "docker-compose.yml", "-f", "docker-compose.qa.yml",
    "exec", "-T", "postgres", "psql", "-U", "adaai", "-d", "adaai",
    "-v", "ON_ERROR_STOP=1", "-c",
    `UPDATE users SET email_verified_at=now() WHERE lower(email)=lower('${escaped}')`
  ], { stdio: "pipe" });
}

test("browser: concurrent protected requests share one refresh after access expiry", async ({ page }) => {
  const address = email();
  await page.goto("/");
  await page.getByRole("button", { name: "Create account", exact: true }).first().click();
  await page.getByLabel("Your name").fill("Single-flight QA");
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill(password);
  await page.locator("form.auth-form").getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Verify your email before signing in.");

  markEmailVerifiedForE2E(address);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill(password);
  await page.locator("form.auth-form").getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("textbox", { name: "Message AdaAI" })).toBeVisible();

  await page.getByRole("textbox", { name: "Message AdaAI" }).fill("single-flight browser test");
  await page.getByRole("button", { name: /Send/ }).click();
  await expect(page.locator(".history button").first()).toBeVisible();

  const appUrl = new URL(page.url());
  await page.context().addCookies([{
    name: "adaai_access_token",
    value: "expired-access-token-for-single-flight-test",
    domain: appUrl.hostname,
    path: "/",
    httpOnly: true,
    sameSite: "Lax"
  }]);

  let refreshCalls = 0;
  await page.route("**/api/v1/auth/refresh", async route => {
    refreshCalls += 1;
    await new Promise(resolve => setTimeout(resolve, 150));
    await route.continue();
  });

  // Both controls issue authenticated requests. Their 401 responses must share
  // the same in-flight refresh promise rather than rotating one cookie twice.
  await Promise.all([
    page.getByRole("button", { name: "Sessions" }).click(),
    page.locator(".history button").first().evaluate(button => (button as HTMLButtonElement).click())
  ]);

  await expect(page.getByRole("dialog", { name: "Signed-in sessions" })).toBeVisible();
  await expect(page.locator(".messages .message")).toHaveCount(2);
  expect(refreshCalls).toBe(1);
});
