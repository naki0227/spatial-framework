import { test as base, expect } from "@playwright/test";

export { expect, type Page } from "@playwright/test";

/** どの試験でも、ページのエラーとアダプターの契約違反（ADAPTER_）が1つもないことを、最後に確かめる。 */
export const test = base.extend<{ noPageErrors: undefined }>({
  noPageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await use(undefined);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});
