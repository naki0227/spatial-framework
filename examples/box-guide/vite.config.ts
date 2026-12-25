import { defineConfig } from "vite";

// 橋渡しを同じ発行元に見せる。HTTPSのページからも読め、他のサイトには公開しない
const proxy = { "/tracking": "http://127.0.0.1:8777" };

export default defineConfig({
  server: { proxy },
  preview: { proxy },
  build: {
    target: "es2022",
    rolldownOptions: {
      input: ["index.html", "room.html"].map((f) => `${import.meta.dirname}/${f}`),
    },
  },
});
