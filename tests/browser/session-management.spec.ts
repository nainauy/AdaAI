import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

const email = () => `browser+${randomUUID()}@example.test`;
const password = "Browser-QA-password-123!";

function markEmailVerifiedForE2E(address) {
  const escaped = address.replace(/'/g, "''");
  execFileSync("docker", [
    "compose", "-f", "docker-compose.yml", "-f", "docker-compose.qa.yml",
    "exec", "-T", "postgres", "psql", "-U", "adaai", "-d", "adaai",
    "-v", "ON_ERROR_STOP=1", "-c",
    `UPDATE users SET email_verified_at=now() WHERE lower(email)=lower('${escaped}')`
  ], { stdio: "pipe" });
}
async function register(page, address) {
  await page.goto("/");
  await page.getByRole("button", { name: "Create account", exact: true }).first().click();
  await page.getByLabel("Your name").fill("Browser QA");
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill(password);
  await page.locator("form.auth-form").getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Verify your email before signing in.");
  await expect(page.getByRole("textbox", { name: "Message AdaAI" })).toHaveCount(0);

  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill(password);
  await page.locator("form.auth-form").getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator('p[role="alert"].error')).toContainText("Verify your email address before signing in.");

  // Test-only database setup allows the remainder of session UI tests to exercise verified users.
  markEmailVerifiedForE2E(address);
  await page.getByLabel("Password").fill(password);
  await page.locator("form.auth-form").getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("textbox", { name: "Message AdaAI" })).toBeVisible();
}

test("desktop: list sessions and revoke another device without signing out this device", async ({ page, browser }) => {
  const address = email();
  await register(page, address);

  const secondContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const secondPage = await secondContext.newPage();
  await secondPage.goto("/");
  await secondPage.getByLabel("Email").fill(address);
  await secondPage.getByLabel("Password").fill(password);
  await secondPage.locator("form.auth-form").getByRole("button", { name: "Sign in" }).click();
  await expect(secondPage.getByRole("textbox", { name: "Message AdaAI" })).toBeVisible();

  await page.getByRole("button", { name: "Sessions" }).click();
  const dialog = page.getByRole("dialog", { name: "Signed-in sessions" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".session-item")).toHaveCount(2);
  await expect(dialog.getByText("Current", { exact: true })).toBeVisible();

  const otherSession = dialog.locator(".session-item:has(.session-actions button)");
  await expect(otherSession).toHaveCount(1);
  await otherSession.getByRole("button", { name: "Sign out" }).click();
  await expect(dialog.locator(".session-item")).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Message AdaAI" })).toBeVisible();

  await secondPage.reload();
  await expect(secondPage.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await secondContext.close();
});

test("mobile: session manager is reachable and fits a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await register(page, email());
  await page.getByRole("button", { name: "Sessions" }).click();
  const dialog = page.getByRole("dialog", { name: "Signed-in sessions" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Current", { exact: true })).toBeVisible();
  const dimensions = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  await expect(dialog.getByRole("button", { name: "Sign out all devices" })).toBeVisible();
});

test("desktop: sign out all devices revokes every browser session", async ({ page, browser }) => {
  const address = email();
  await register(page, address);

  const secondContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const secondPage = await secondContext.newPage();
  await secondPage.goto("/");
  await secondPage.getByLabel("Email").fill(address);
  await secondPage.getByLabel("Password").fill(password);
  await secondPage.locator("form.auth-form").getByRole("button", { name: "Sign in" }).click();
  await expect(secondPage.getByRole("textbox", { name: "Message AdaAI" })).toBeVisible();

  await page.getByRole("button", { name: "Sessions" }).click();
  const dialog = page.getByRole("dialog", { name: "Signed-in sessions" });
  await expect(dialog.locator(".session-item")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Sign out all devices" }).click();

  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await secondPage.reload();
  await expect(secondPage.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await secondContext.close();
});

test("authentication: invalid password displays a safe error without creating a session", async ({ page }) => {
  const address = email();
  await register(page, address);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill("Wrong-password-123!");
  await page.locator("form.auth-form").getByRole("button", { name: "Sign in" }).click();

  await expect(page.locator('p[role="alert"].error')).toContainText("Email or password is incorrect.");
  await expect(page.getByRole("textbox", { name: "Message AdaAI" })).toHaveCount(0);
});


test("email authentication: recovery and verification screens expose safe states", async ({ page }) => {
  await page.goto("/forgot-password");
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email").fill(email());
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("If the account is eligible");

  await page.goto("/verify-email");
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  await page.getByLabel("Email").fill(email());
  await page.getByRole("button", { name: "Resend verification email" }).click();
  await expect(page.getByRole("status")).toContainText("If the account is eligible");

  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await expect(page.locator('p[role="alert"].error').filter({ hasText: "Reset token is missing" })).toBeVisible();
});
