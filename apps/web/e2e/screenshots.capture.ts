import { expect, test, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { API, apiGet, login, USERS } from "./helpers";

/**
 * Real screenshots of the running app with the SYNTHETIC Northstar Labs demo data.
 * Run with `make screenshots` (reseeds first). Output: docs/screenshots/<SHOT_DIR>/*.png
 * (default: midnight-edition; the pre-redesign baseline lives in before-redesign).
 */
const OUT = resolve(__dirname, "../../../docs/screenshots", process.env.SHOT_DIR ?? "midnight-edition");
const shot = async (page: Page, name: string, opts: { fullPage?: boolean } = {}) => {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600); // let layout animations settle
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: opts.fullPage ?? false });
};

test.describe.configure({ mode: "serial" });

test("login", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/login");
  await expect(page.getByText("Demo personas")).toBeVisible();
  await shot(page, "01-login");
});

test("employee workspace", async ({ page }) => {
  await login(page, USERS.maya);
  await page.goto("/home"); // sign-in lands on My Day
  await expect(page.getByText("Current assignments")).toBeVisible();
  await shot(page, "02-employee-dashboard");
  await page.getByRole("button", { name: "Share an update" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Project").selectOption({ label: "Payment Gateway Integration (PGW)" });
  await dialog.getByLabel(/What are you working on/).fill("Webhook signature verification");
  await dialog.getByLabel("Next step").fill("Run the sandbox suite once credentials arrive");
  await dialog.getByRole("button", { name: /I'm blocked on something/ }).click();
  await dialog.getByLabel("What's blocking you?").fill("Waiting on processor sandbox credentials");
  await shot(page, "10-update-composer");
});

test("manager workspace", async ({ page }) => {
  await login(page, USERS.daniel);
  await page.goto("/team-pulse");
  await expect(page.getByRole("heading", { name: "Your Team, At a Glance" })).toBeVisible();
  await shot(page, "03-manager-team-pulse");
  await page.goto("/blockers?scope=queue");
  await shot(page, "11-blocker-queue");
  const blockers = await apiGet<Array<{ id: string; title: string }>>(page, "/blockers?scope=queue");
  const b = blockers.body.find((x) => x.title.startsWith("Processor sandbox")) ?? blockers.body[0]!;
  await page.goto(`/blockers/${b.id}`);
  await shot(page, "12-blocker-timeline");
  await page.goto("/meetings");
  await page.getByRole("link", { name: /Payments weekly sync/ }).first().click();
  await expect(page.getByText(/need discussion/)).toBeVisible();
  await shot(page, "14-meeting-brief", { fullPage: true });
});

test("leadership workspace", async ({ page }) => {
  await login(page, USERS.elena);
  await page.goto("/leadership");
  await expect(page.getByText("Department health")).toBeVisible();
  await shot(page, "04-leadership-dashboard", { fullPage: true });
});

test("company map", async ({ page }) => {
  await login(page, USERS.maya);
  await page.goto("/map");
  await page.locator(".react-flow__node-department", { hasText: "Engineering" }).click();
  await page.locator(".react-flow__node-team", { hasText: "Payments" }).click();
  await expect(page.locator(".react-flow__node-person", { hasText: "Maya Chen" })).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, "05-company-map-people");
  await page.getByRole("button", { name: "Close details" }).click();
  // The camera may have glided so the node sits outside the viewport; dispatch the click directly.
  await page.locator(".react-flow__node-person", { hasText: "Maya Chen" }).dispatchEvent("click");
  await expect(page.getByRole("complementary", { name: /person details/i })).toBeVisible();
  await page.waitForTimeout(700);
  await shot(page, "23-company-map-inspector");
  await page.goto("/map?mode=work");
  await expect(page.locator(".react-flow__node-project", { hasText: "Checkout Launch" })).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, "06-company-map-work");
});

test("teams, roadmap, projects, dependencies", async ({ page }) => {
  await login(page, USERS.priya);
  const teams = await apiGet<Array<{ id: string; name: string }>>(page, "/teams");
  await page.goto(`/teams/${teams.body.find((t) => t.name === "Payments")!.id}`);
  await shot(page, "07-team-profile");
  await page.goto("/roadmap");
  await shot(page, "08-roadmap-timeline");
  const projects = await apiGet<Array<{ id: string; key: string }>>(page, "/projects");
  const chk = projects.body.find((p) => p.key === "CHK")!;
  await page.goto(`/projects/${chk.id}`);
  await shot(page, "09-project-detail");
  await page.goto(`/dependencies?projectId=${projects.body.find((p) => p.key === "PGW")!.id}`);
  await page.waitForTimeout(800);
  await shot(page, "13-dependency-explorer");
  await page.goto(`/dependencies?projectId=${projects.body.find((p) => p.key === "PGW")!.id}&mode=impact`);
  await page.waitForTimeout(800);
  await shot(page, "24-dependency-impact-mode");
});

test("administration", async ({ page }) => {
  await login(page, USERS.sam);
  await page.goto("/admin/reporting");
  await page.getByLabel("Person").selectOption({ label: "Maya Chen — Software Engineering Intern" });
  await expect(page.getByText("Reports to").first()).toBeVisible();
  await shot(page, "15-admin-reporting");
  await page.goto("/admin/permissions");
  await page.getByLabel("Member").selectOption({ label: "Sam Patel — Head of Operations" });
  await page.getByLabel("Resource", { exact: true }).selectOption({ label: "Customer Health Score" });
  await page.getByRole("button", { name: "Inspect" }).click();
  await expect(page.getByText("project.viewDetails")).toBeVisible();
  await shot(page, "16-admin-permission-inspector");
});

test("directory, meetings and admin overview", async ({ page }) => {
  await login(page, USERS.sam);
  await page.goto("/directory?tab=teams");
  await shot(page, "18-directory");
  await page.goto("/meetings");
  await shot(page, "19-meetings");
  await page.goto("/admin");
  await shot(page, "20-admin-overview");
});

test("tablet dashboard", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await login(page, USERS.daniel);
  await page.goto("/team-pulse");
  await shot(page, "21-tablet-team-pulse");
  await context.close();
});

test("mobile navigation", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await login(page, USERS.maya);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.waitForTimeout(400);
  await shot(page, "22-mobile-navigation");
  await context.close();
});

test("mobile dashboard", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await login(page, USERS.maya);
  await page.goto("/home");
  await expect(page.getByText("Current assignments")).toBeVisible();
  await shot(page, "17-mobile-dashboard");
  await context.close();
});

// Ask the Mesh (optional AI layer). Captured with COPILOT_PROVIDER=fake, so the answer text comes from
// the scripted demo provider; the citations, hrefs and map focus are the real server-side ones.
test("ask the mesh", async ({ page }) => {
  await login(page, USERS.daniel);
  await page.goto("/ask");
  await page.getByLabel("Ask a question about your company").fill("What's blocking Checkout Launch?");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("list", { name: "Sources" })).toBeVisible();
  await shot(page, "25-ask-the-mesh");
  await page.getByRole("link", { name: /cited records? on the Company Map/ }).click();
  await expect(page.getByRole("region", { name: "Records from Ask the Mesh" })).toContainText("Showing");
  await page.evaluate(() => window.scrollTo(0, 0)); // the Ask page's scroll position carries over
  await page.waitForTimeout(800); // camera glide
  await shot(page, "26-ask-the-mesh-on-map");
});

// My Day: the personal brief that sign-in lands on, its one-click actions and the morning digest.
test("my day", async ({ page }) => {
  await login(page, USERS.daniel);
  await expect(page.getByRole("heading", { name: "What's blocking my work" })).toBeVisible();
  await shot(page, "27-my-day", { fullPage: true });
  const waiting = page.getByRole("list", { name: "Waiting on me" });
  await waiting.getByRole("button", { name: /^Quick update on / }).first().click();
  await waiting.getByLabel(/What are you focused on\?/).fill("Chasing the processor for sandbox credentials");
  await shot(page, "28-my-day-quick-update");
});

test("my day mobile", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await login(page, USERS.maya);
  await expect(page.getByRole("heading", { name: "Waiting on me" })).toBeVisible();
  await shot(page, "29-my-day-mobile");
  await context.close();
});

// The digest is queued through the DEMO_MODE-only trigger (the same outbox path as the 08:00 schedule).
test("my day digest", async ({ page }) => {
  await login(page, USERS.daniel);
  const queued = await page.evaluate(async (api) => {
    const csrf = decodeURIComponent(document.cookie.split("; ").find((c) => c.startsWith("wm_csrf="))?.split("=")[1] ?? "");
    const res = await fetch(`${api}/api/me/my-day/dev/digest`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: "{}" });
    return res.status;
  }, API);
  expect(queued).toBe(200);
  await expect.poll(async () => (await apiGet<{ items: Array<{ type: string }> }>(page, "/notifications")).body.items.some((n) => n.type === "MY_DAY_DIGEST"), { timeout: 20_000 }).toBe(true);
  await page.goto("/notifications");
  await expect(page.getByText(/My Day: .* waiting on you/).first()).toBeVisible();
  await shot(page, "30-my-day-digest");
});
