import { expect, test } from "@playwright/test";
import { apiGet, login, USERS } from "./helpers";

test.describe.configure({ mode: "serial" });

const SECTIONS = ["Waiting on me", "What changed on my work", "What's blocking my work", "Coming up"];

test("Journey I — Maya lands on My Day, about her own work only", async ({ page }) => {
  await login(page, USERS.maya);
  await expect(page).toHaveURL(/\/my-day$/);
  await expect(page.getByRole("heading", { level: 1, name: "My Day, Maya" })).toBeVisible();
  for (const name of SECTIONS) await expect(page.getByRole("heading", { name })).toBeVisible();

  // Her update is due on Checkout Launch; "More detail" opens the full composer on that project.
  const waiting = page.getByRole("list", { name: "Waiting on me" });
  await expect(waiting.getByRole("link", { name: "Checkout Launch" })).toBeVisible();
  await waiting.getByRole("button", { name: "Quick update on Checkout Launch" }).click();
  await waiting.getByRole("button", { name: "More detail" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Project")).toHaveValue(/[0-9a-f-]{36}/);
  await expect(dialog.getByLabel("Project").locator("option:checked")).toHaveText("Checkout Launch (CHK)");
  await page.keyboard.press("Escape");

  // Restricted work never appears, and the brief matches what her own API calls return.
  await expect(page.getByText("Project Atlas")).toHaveCount(0);
  const brief = await apiGet<{ waiting: { items: Array<{ title: string }> }; firstVisit: boolean }>(page, "/me/my-day");
  expect(brief.status).toBe(200);
  expect(JSON.stringify(brief.body)).not.toContain("Atlas");
  // Opening the page recorded the visit.
  expect(brief.body.firstVisit).toBe(false);
});

test("Journey I — Maya shares a quick update from Waiting on me, and it stays done", async ({ page }) => {
  await login(page, USERS.maya);
  const waiting = page.getByRole("list", { name: "Waiting on me" });
  await waiting.getByRole("button", { name: "Quick update on Checkout Launch" }).click();
  // The note is required.
  await waiting.getByRole("button", { name: "Share update" }).click();
  await expect(waiting.getByRole("alert")).toHaveText("Add a short note about what you're focused on.");
  await waiting.getByLabel(/What are you focused on\?/).fill("E2E: checkout copy review from My Day");
  await waiting.getByRole("button", { name: "Share update" }).click();
  await expect(page.getByText("Update shared")).toBeVisible();
  await expect(waiting.getByRole("link", { name: "Checkout Launch" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Waiting on me" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Waiting on me" }).getByRole("link", { name: "Checkout Launch" })).toHaveCount(0);
  const updates = await apiGet<Array<{ currentFocus: string; project: { name: string } | null }>>(page, "/updates?authorId=me");
  expect(updates.body.find((u) => u.currentFocus === "E2E: checkout copy review from My Day")?.project?.name).toBe("Checkout Launch");
});

test("Journey I — Daniel sees the dependency he owns and confirmed problems kept apart from potential impact", async ({ page }) => {
  await login(page, USERS.daniel);
  await expect(page).toHaveURL(/\/my-day$/);
  const waiting = page.getByRole("list", { name: "Waiting on me" });
  await expect(waiting.getByText(/is waiting on this, and you own it/)).toBeVisible();
  await expect(waiting.getByText("Checkout needs live payment processing before the end-to-end flow milestone.")).toBeVisible();
  // Nothing in his inbox is about his reports' posting.
  await expect(waiting.getByText(/Maya Chen/)).toHaveCount(0);

  const confirmed = page.getByRole("region", { name: "Confirmed problems" });
  await expect(confirmed.getByRole("link", { name: "Payment Gateway Integration" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What's blocking my work" })).toBeVisible();
});

test("Journey I — an explicit next still wins over My Day", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/login?next=/projects");
  await page.getByLabel("Work email").fill(USERS.priya);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button", { name: /^Sign in/ }).click();
  // Match the path, not the URL: "/login?next=/projects" also ends in "/projects".
  await page.waitForURL((url) => url.pathname === "/projects");
  // My Day still works when reached directly; an empty inbox gets the calm empty state, not an error.
  await page.goto("/my-day");
  await expect(page.getByRole("heading", { name: "Waiting on me" })).toBeVisible();
  const inbox = await apiGet<{ counts: { total: number } }>(page, "/me/waiting-on-me");
  if (inbox.body.counts.total === 0) await expect(page.getByText("Nothing is waiting on you")).toBeVisible();
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0); // outside main: Next.js route announcer
});
