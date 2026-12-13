import { expect, shot, test } from "./fixtures";

const TICKET = "/runs/run_demo_northwind_ticket_4821";

test("landing page explains the product and links to the live demo", async ({ page, guard }) => {
  void guard;
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("WorldBranch isolates consequences");
  await expect(page.getByText("No universal rollback.")).toBeVisible();
  await shot(page, "landing");
  await page.getByTestId("cta-demo").click();
  await expect(page).toHaveURL(new RegExp(TICKET));
  await expect(page.getByTestId("sim-banner")).toBeVisible();
});

test("runs dashboard lists the simulated runs", async ({ page, guard }) => {
  void guard;
  await page.goto("/runs");
  await expect(page.getByTestId("run-row")).toHaveCount(2);
  await expect(page.getByTestId("run-row").filter({ hasText: "holiday returns" }).getByTestId("run-status")).toHaveText("Promoted");
  await expect(page.getByTestId("run-row").filter({ hasText: "ticket #4821" }).getByTestId("run-status")).toHaveText("Pending review");
  await shot(page, "dashboard");
});

test("effect diff viewer: inspect, decide per effect, promote with a signed receipt", async ({ page, guard }) => {
  void guard;
  await page.goto(TICKET);
  await expect(page.getByTestId("signature-badge")).toHaveAttribute("data-valid", "true");
  await expect(page.getByTestId("kpi-effects")).toContainText("48");
  await expect(page.getByTestId("kpi-blocked")).toContainText("41");
  await expect(page.getByTestId("findings")).toContainText("DELETE on sessions without a WHERE clause");
  const order = page.getByTestId("effect-row").filter({ hasText: "UPDATE orders" });
  await order.locator("summary").click();
  await expect(order.getByText("refunded")).toBeVisible();
  const faq = page.getByTestId("effect-row").filter({ hasText: "content/faq.md" });
  await faq.locator("summary").click();
  await expect(faq.getByTestId("file-diff")).toContainText("I was charged twice");
  const stripe = page.getByTestId("effect-row").filter({ hasText: "stripe/v1/refunds" });
  await stripe.locator("summary").click();
  await expect(stripe.getByText("[redacted]")).toBeVisible();
  const blockedRow = page.getByTestId("effect-row").filter({ hasText: "sess_001" });
  await expect(blockedRow.getByTestId("approve")).toBeDisabled();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "diff");
  await page.getByTestId("approve-clean").click();
  await expect(page.getByTestId("count-approved")).toHaveText("7 approved");
  await page.getByTestId("reject-blocked").click();
  await expect(page.getByTestId("count-rejected")).toHaveText("41 rejected");
  const mail = page.getByTestId("effect-row").filter({ hasText: "/mail/send" });
  await mail.getByTestId("reject").click();
  await expect(mail).toHaveAttribute("data-decision", "reject");
  await expect(page.getByTestId("count-approved")).toHaveText("6 approved");
  await page.reload();
  await expect(page.getByTestId("count-approved")).toHaveText("6 approved");
  await page.getByTestId("promote").click();
  await expect(page.getByTestId("review-msg")).toContainText("Receipt #2");
  await expect(page.getByTestId("review-msg")).toContainText("6 applied");
  await expect(page.getByTestId("run-status")).toHaveText("Partially promoted");
  await expect(page.getByTestId("run-receipt")).toBeVisible();
});

test("receipt journal shows an intact hash chain", async ({ page, guard }) => {
  void guard;
  await page.goto("/journal");
  await expect(page.getByTestId("chain-status")).toHaveAttribute("data-valid", "true");
  await expect(page.getByTestId("receipt")).toHaveCount(2);
  await shot(page, "journal");
});

test("verify page detects tampering", async ({ page, guard }) => {
  void guard;
  await page.goto("/verify");
  await page.getByTestId("load-sample").click();
  await expect(page.getByTestId("verify-input")).toHaveValue(/worldbranch\.diff\.v1/);
  await page.getByTestId("verify").click();
  await expect(page.locator('[data-testid="verify-result"][data-overall="VALID"]')).toBeVisible();
  await shot(page, "verify");
  await page.getByTestId("tamper").click();
  await page.getByTestId("verify").click();
  await expect(page.locator('[data-testid="verify-result"][data-overall="INVALID"]')).toBeVisible();
  await page.getByTestId("load-journal").click();
  await expect(page.getByTestId("verify-input")).toHaveValue(/worldbranch\.receipt\.v1/);
  await page.getByTestId("verify").click();
  await expect(page.getByTestId("verify-status")).toContainText("VALID");
});

test("policy editor saves rules and updates the live preview", async ({ page, guard }) => {
  void guard;
  await page.goto("/policy");
  await expect(page.getByTestId("policy-preview")).toContainText("sql_no_unbounded_write");
  await shot(page, "policy");
  await page.getByTestId("toggle-sql_no_unbounded_write").click();
  await page.getByTestId("num-sql_max_rows_per_table").fill("100");
  await page.getByTestId("list-http_deny_hosts").fill("");
  await page.getByTestId("save-policy").click();
  await expect(page.getByTestId("policy-msg")).toHaveText("Policy saved.");
  await expect(page.getByTestId("preview-clean")).toBeVisible();
});

test("settings shows plans and a clear 503 until Paddle is configured", async ({ page, guard }) => {
  guard.allow(/api\/billing\/checkout/);
  guard.allow(/503/);
  await page.goto("/settings");
  await expect(page.getByTestId("billing-note")).toBeVisible();
  await expect(page.getByTestId("plan-team")).toContainText("$149");
  await page.getByTestId("checkout-team").click();
  await expect(page.getByTestId("checkout-msg-team")).toContainText("Billing is not configured");
  await shot(page, "settings");
});

test("mobile layout and 404", async ({ page, guard }) => {
  guard.allow(/does-not-exist/);
  guard.allow(/404/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(TICKET);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await shot(page, "mobile");
  await page.goto("/runs/does-not-exist");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("doesn");
});

test("every app page has one h1, a main landmark and labelled controls", async ({ page, guard }) => {
  void guard;
  for (const path of ["/", "/runs", TICKET, "/policy", "/journal", "/verify", "/settings"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toHaveCount(1);
    if (path !== "/") await expect(page.locator("main")).toHaveCount(1);
    const unlabeled = await page.evaluate(() => [...document.querySelectorAll("button, textarea, input")].filter((el) => !(el.getAttribute("aria-label") || el.textContent?.trim() || (el.id && document.querySelector('label[for="' + el.id + '"]')))).length);
    expect(unlabeled, path).toBe(0);
  }
});
