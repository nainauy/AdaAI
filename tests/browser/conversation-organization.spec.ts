import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

const email = () => `conversation-organization+${randomUUID()}@example.test`;
const password = "Conversation-Organization-QA-123!";

function markEmailVerifiedForE2E(address: string) {
  const escaped = address.replace(/'/g, "''");
  execFileSync("docker", [
    "compose", "-f", "docker-compose.yml", "-f", "docker-compose.qa.yml",
    "exec", "-T", "postgres", "psql", "-U", "adaai", "-d", "adaai",
    "-v", "ON_ERROR_STOP=1", "-c",
    `UPDATE users SET email_verified_at=now() WHERE lower(email)=lower('${escaped}')`
  ], { stdio: "pipe" });
}

test("browser: conversation search, pin, rename, archive, and mobile history", async ({ page }) => {
  const address = email();
  await page.goto("/");
  await page.getByRole("button", { name: "Create account", exact: true }).first().click();
  await page.getByLabel("Your name").fill("Conversation Organization QA");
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

  const initialTitle = "observatory notes for UI QA";
  await page.getByRole("textbox", { name: "Message AdaAI" }).fill(initialTitle);
  await page.getByRole("button", { name: /Send/ }).click();
  await expect(page.locator(".history-item").filter({ hasText: initialTitle })).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search conversations" });
  await search.fill("observatory notes");
  const result = page.locator(".history-item").filter({ hasText: initialTitle });
  await expect(result).toBeVisible();
  await page.getByRole("button", { name: `Pin conversation ${initialTitle}` }).click();
  await expect(page.getByRole("button", { name: `Unpin conversation ${initialTitle}` })).toBeVisible();

  page.once("dialog", dialog => dialog.accept("Observation log"));
  await page.getByRole("button", { name: `Rename conversation ${initialTitle}` }).click();
  await expect(page.locator(".history-item").filter({ hasText: "Observation log" })).toBeVisible();
  await page.getByRole("button", { name: "Archive conversation Observation log" }).click();
  await expect(page.locator(".history-item")).toHaveCount(0);
  await page.getByRole("button", { name: "Archived", exact: true }).click();
  await expect(page.locator(".history-item").filter({ hasText: "Observation log" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.locator(".sidebar.mobile-open")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search conversations" })).toBeVisible();
  await page.getByRole("button", { name: "Restore conversation Observation log" }).click();
  await expect(page.locator(".sidebar.mobile-open")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.locator(".sidebar.mobile-open")).toHaveCount(0);
});

