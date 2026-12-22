import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScript } from "./support/load-typescript.mjs";

function page(lang, tags) {
  const elements = [];
  function element(selector, attributes) {
    return {
      selector,
      tagName: selector.startsWith("link") ? "LINK" : "META",
      getAttribute: (name) => attributes[name] ?? null,
      hasAttribute: (name) => name in attributes,
      setAttribute: (name, value) => (attributes[name] = value),
      removeAttribute: (name) => delete attributes[name],
      cloneNode: () => element(selector, { ...attributes }),
      matches: (selectors) => selectors.split(", ").includes(selector),
      remove() {
        elements.splice(elements.indexOf(this), 1);
      },
    };
  }
  for (const [selector, attrs] of tags) elements.push(element(selector, attrs));
  return {
    documentElement: { lang },
    head: { appendChild: (node) => elements.push(node) },
    querySelectorAll: (selector) => elements.filter((node) => node.matches(selector)),
    querySelector: (selector) => elements.find((node) => node.matches(selector)),
    elements,
  };
}

function navigate(document, incoming) {
  class DOMParser {
    parseFromString() {
      return incoming;
    }
  }
  const utils = loadTypeScript("src/swup/hooks/utils.ts");
  const { updateMetaTags } = loadTypeScript("src/swup/hooks/meta.ts", { document, DOMParser }, { "./utils": utils });
  updateMetaTags("<html></html>");
}

test("从作者归档切到无摘要页面时同步语言并清理过期的页面信息", () => {
  const document = page("zh-CN", [
    ['meta[name="description"]', { name: "description", content: "作者简介" }],
    ['meta[property="profile:username"]', { property: "profile:username", content: "author" }],
    ['link[rel="canonical"]', { rel: "canonical", href: "/authors/author" }],
    ['meta[property^="og:url"]', { property: "og:url", content: "/authors/author" }],
    ['meta[name="google-site-verification"]', { name: "google-site-verification", content: "site" }],
  ]);
  navigate(document, page("en", []));
  assert.equal(document.documentElement.lang, "en");
  assert.deepEqual(
    document.elements.map((node) => node.getAttribute("name")),
    ["google-site-verification"],
  );
});

test("切换文章保留多个标签，连续进入商城时不重复加载样式", () => {
  const style = [
    "link[data-swup-conditional]",
    { "data-swup-conditional": "shop", rel: "stylesheet", href: "/shop.css?v=2" },
  ];
  const document = page("zh-CN", [style]);
  const incoming = page("zh-CN", [
    style,
    ...["茶", "牛奶"].map((content) => ['meta[property^="article:tag"]', { property: "article:tag", content }]),
  ]);
  navigate(document, incoming);
  assert.equal(document.querySelectorAll(style[0]).length, 1);
  assert.deepEqual(
    document.querySelectorAll('meta[property^="article:tag"]').map((el) => el.getAttribute("content")),
    ["茶", "牛奶"],
  );
});
