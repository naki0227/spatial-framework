import { expect, type Page, test } from "./test.ts";

const SITE = "http://localhost:4176/spatial-framework/";
// iPhoneのブラウザで、上下の帯を除いた大きさ
test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

// 照明が当たった後の、画面での色
const ORANGE = [191, 120, 59];
const TEAL = [63, 115, 131];

/** 画面に映った色から物の中心を探す。計算で求めると、画面の外へはみ出していても気づけない。 */
async function find(page: Page, [r, g, b]: number[]): Promise<{ x: number; y: number }> {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ([data, want]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const { width, height } = image;
      const context = new OffscreenCanvas(width, height).getContext("2d");
      if (!context) throw new Error("no canvas");
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      const hue = (c: number[]) => {
        const max = Math.max(...c);
        return c.map((v) => v / max);
      };
      const goal = hue(want);
      const at: number[][] = [];
      for (let i = 0; i < pixels.length; i += 4) {
        const c = [pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0];
        if (Math.max(...c) < 60) continue;
        if (hue(c).every((v, k) => Math.abs(v - (goal[k] ?? 0)) < 0.09)) {
          at.push([(i / 4) % width, Math.floor(i / 4 / width)]);
        }
      }
      if (at.length < 100) throw new Error(`色が見つからない: ${at.length}`);
      const xs = at.map(([x]) => x ?? 0);
      // 端に触れていれば、はみ出している
      if (Math.min(...xs) < 2 || Math.max(...xs) > width - 3)
        throw new Error("画面からはみ出している");
      const mean = (k: number) => at.reduce((sum, p) => sum + (p[k] ?? 0), 0) / at.length;
      return { x: mean(0), y: mean(1) };
    },
    [png, [r, g, b]] as [string, number[]],
  );
}

/** 本物のタッチとして送る。画面が指で流れると、ここで中断になる。 */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove", rate: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: [{ x: from.x + (to.x - from.x) * rate, y: from.y + (to.y - from.y) * rate }],
    });
  await touch("touchStart", 0);
  for (let step = 1; step <= 10; step++) await touch("touchMove", step / 10);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("スマホの大きさで入口から開き、指で箱を目標へ運べる", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("link", { name: "箱を運ぶ" }).tap();
  await expect(page.locator("#status")).toHaveText("idle");
  await page.waitForTimeout(300);
  await drag(page, await find(page, ORANGE), await find(page, TEAL));
  await expect(page.locator("#status")).toHaveText("placed");
});

test("スマホの大きさで、部屋の家具がボタンに隠れず、指で動かせる", async ({ page }) => {
  await page.goto(`${SITE}room-layout/`);
  const layout = () => page.evaluate(() => document.body.dataset.layout);
  await expect.poll(layout).toBeTruthy();
  await page.waitForTimeout(300);
  const before = await layout();
  const panel = await page.locator("#panel").boundingBox();
  const lamp = await find(page, [242, 193, 78]);
  const sofa = await find(page, [200, 85, 61]);
  await find(page, [88, 139, 139]);
  if (!panel) throw new Error("ボタンがない");
  expect(lamp.y).toBeGreaterThan(panel.y + panel.height);
  await drag(page, sofa, { x: sofa.x + 60, y: sofa.y });
  await expect.poll(layout).not.toBe(before);
  // 指を離した直後のタップは、ブラウザが続けて触ったとみなし、クリックを出さない。人の速さに合わせる
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "元に戻す" }).tap();
  await expect.poll(layout).toBe(before);
});

test("スマホの大きさで、家具を指で動かせる。大きさを入れる欄を出しても、はみ出さない", async ({
  page,
}) => {
  await page.goto(`${SITE}room-makeover/`);
  await expect(page.locator("#ar")).toBeEnabled();
  await page.waitForTimeout(300);
  const layout = () => page.locator("body").getAttribute("data-layout");
  const before = await layout();
  // ソファの布の色
  const sofa = await find(page, [95, 125, 110]);
  await drag(page, sofa, { x: sofa.x + 40, y: sofa.y });
  await expect.poll(layout).not.toBe(before);
  await expect(page.locator("#name")).not.toBeEmpty();
  await expect(page.locator("#w")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("入口のページのリンク先がそろっていて、横にはみ出さない", async ({ page }) => {
  await page.goto(SITE);
  const links = await page
    .locator('a[href^="./"]')
    .evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href));
  expect(links).toHaveLength(8);
  for (const link of links) expect((await page.request.get(link)).status(), link).toBe(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
