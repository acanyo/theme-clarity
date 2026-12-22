import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";
import { compile } from "sass";
import { loadTypeScript } from "./support/load-typescript.mjs";

test("文章卡片在没有 :has 和容器查询时也为封面留出空间", () => {
  const { css } = compile("src/styles/scss/components/_post-card.scss");
  const rules = postcss.parse(css).nodes.filter((node) => node.type === "rule");
  for (const [template, body] of [
    ["post-list", ".article-body"],
    ["post-card", "article"],
  ]) {
    const html = readFileSync(new URL(`../templates/modules/${template}.html`, import.meta.url), "utf8");
    assert.match(html, /th:classappend="[^"]*'has-cover'"/);
    const rule = rules.find((node) => node.selectors.includes(`.article-card.has-cover > ${body}`));
    assert.ok(rule?.nodes.some((decl) => decl.prop === "width" && decl.value.startsWith("calc(100% -")));
  }
});

function image(overrides = {}) {
  const classes = new Set();
  return Object.assign(new EventTarget(), {
    src: "https://example.test/original.jpg",
    srcset: "/small.jpg 400w, /medium.jpg 800w",
    currentSrc: "https://example.test/medium.jpg",
    complete: false,
    naturalWidth: 0,
    classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) },
    loaded: () => classes.has("loaded"),
    matches(selector) {
      return selector === ".article-card .article-cover[srcset]" && !!this.srcset;
    },
    getAttribute(name) {
      return this[name] || null;
    },
    removeAttribute(name) {
      this[name] = "";
    },
    ...overrides,
  });
}

function initialize(...images) {
  const document = { querySelectorAll: () => images };
  const { initImageLoaded } = loadTypeScript("src/utils/image.ts", { document });
  initImageLoaded();
  return initImageLoaded;
}

test("懒加载的封面在 Swup 重复初始化后仅回退一次，原图加载完成再停止骨架屏", () => {
  const cover = image();
  const reinitialize = initialize(cover);
  reinitialize();
  assert.ok(cover.srcset);
  cover.dispatchEvent(new Event("error"));
  assert.equal(cover.srcset, "");
  assert.equal(cover.src, "https://example.test/original.jpg");
  assert.equal(cover.loaded(), false);
  cover.naturalWidth = 1200;
  cover.dispatchEvent(new Event("load"));
  assert.equal(cover.loaded(), true);
});

test("初始化前缩略图已失败时也尝试原图，原图失败后结束加载", () => {
  const cover = image({ complete: true });
  initialize(cover);
  assert.equal(cover.srcset, "");
  assert.equal(cover.loaded(), false);
  cover.dispatchEvent(new Event("error"));
  assert.equal(cover.loaded(), true);
});

test("已显示的封面切换到失效的缩略图后仍能回退", () => {
  const cover = image({ complete: true, naturalWidth: 400, currentSrc: "https://example.test/small.jpg" });
  initialize(cover);
  assert.equal(cover.loaded(), true);
  assert.ok(cover.srcset);
  cover.naturalWidth = 0;
  cover.currentSrc = "https://example.test/medium.jpg";
  cover.dispatchEvent(new Event("error"));
  assert.equal(cover.srcset, "");
  assert.equal(cover.loaded(), false);
});

test("不改写普通图片或已经选择原图的封面", () => {
  const other = image({ matches: () => false });
  const original = image();
  original.currentSrc = original.src;
  initialize(other, original);
  for (const img of [other, original]) {
    img.dispatchEvent(new Event("error"));
    assert.ok(img.srcset);
    assert.equal(img.loaded(), true);
  }
});
