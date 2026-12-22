import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScript } from "./support/load-typescript.mjs";

function pagination(path, page = 1) {
  const document = new EventTarget();
  const { pathname, search } = new URL(path, "https://shop.test");
  const location = { pathname, search, href: path };
  const window = { location };
  const wrapper = {
    getAttribute: (key) =>
      ({
        "data-current-page": String(page),
        "data-total-pages": "4",
        "data-query-pagination": pathname === "/shop/products" ? "true" : null,
      })[key],
  };
  document.querySelector = () => wrapper;
  class Element {
    closest(selector) {
      return selector === ".pagination-wrapper" ? wrapper : null;
    }
  }
  loadTypeScript(
    "src/alpine/pagination.ts",
    {
      document,
      window,
      URLSearchParams,
      HTMLInputElement: Element,
      HTMLTextAreaElement: Element,
      HTMLSelectElement: Element,
    },
    { "../swup/swup": { getSwupInstance: () => null }, "../utils/toast": {} },
  );
  return {
    click(target) {
      window.goToPageNumber({ dataset: { page: String(target) }, closest: () => wrapper });
      return location.href;
    },
    key(key) {
      const event = new Event("keydown", { cancelable: true });
      Object.defineProperty(event, "target", { value: { closest: () => null, classList: { contains: () => false } } });
      event.key = key;
      document.dispatchEvent(event);
      return location.href;
    },
  };
}

test("商城首页使用查询参数分页，保留分类、多个标签和排序", () => {
  const path = "/shop/products?categoryId=5&tag=tea&tag=milk&sort=minPrice%2Casc";
  assert.equal(pagination(path).click(2), path + "&page=2");
  assert.equal(pagination("/shop/products").click(3), "/shop/products?page=3");
  assert.equal(pagination(path + "&page=2", 2).click(1), path);
});

test("商品页键盘导航保留筛选，首尾不越界", () => {
  const path = "/shop/products?tag=tea";
  assert.equal(pagination(path).key("ArrowRight"), path + "&page=2");
  assert.equal(pagination(path).key("ArrowLeft"), path);
  assert.equal(pagination(path + "&page=2", 2).key("ArrowLeft"), path);
  assert.equal(pagination(path + "&page=4", 4).key("ArrowRight"), path + "&page=4");
});

test("文章和分类仍使用路径分页", () => {
  assert.equal(pagination("/").click(2), "/page/2");
  assert.equal(pagination("/categories/tea?language=en").click(2), "/categories/tea/page/2?language=en");
});

test("首页按最近更新排序时，翻页和回到第一页都保留排序条件", () => {
  assert.equal(pagination("/?sort=update").click(2), "/page/2?sort=update");
  assert.equal(pagination("/page/2?sort=update", 2).click(1), "/?sort=update");
});
