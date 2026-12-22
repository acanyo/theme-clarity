import { getMetaKey, getResourceKey } from "./utils";

// Meta 标签选择器列表
const META_SELECTORS = [
  // 基础 SEO meta 标签
  'meta[name="description"]',
  'meta[name="keywords"]',
  'meta[name="author"]',
  'meta[name="generator"]',
  // Open Graph 标签
  'meta[property^="og:site_name"]',
  'meta[property^="og:locale"]',
  'meta[property^="og:type"]',
  'meta[property^="og:title"]',
  'meta[property^="og:description"]',
  'meta[property^="og:url"]',
  'meta[property^="og:image"]',
  'meta[property="profile:username"]',
  'meta[property^="article:published_time"]',
  'meta[property^="article:modified_time"]',
  'meta[property^="article:author"]',
  'meta[property^="article:section"]',
  'meta[property^="article:tag"]',
  // Twitter Card 标签
  'meta[name^="twitter:card"]',
  'meta[name^="twitter:title"]',
  'meta[name^="twitter:description"]',
  'meta[name^="twitter:image"]',
  'meta[name^="twitter:creator"]',
  'link[rel="canonical"]',
];

// 条件资源选择器（样式和脚本）
const CONDITIONAL_RESOURCE_SELECTORS = ["link[data-swup-conditional]", "script[data-swup-conditional]"];

// 条件样式选择器（仅样式，用于预加载）
const CONDITIONAL_STYLE_SELECTOR = 'link[data-swup-conditional][rel="stylesheet"]';

/**
 * 预加载条件样式
 * 在 Swup 内容替换前调用，提前加载新页面需要的样式，防止闪烁
 *
 * @param responseText - Swup 请求的响应文本
 * @returns Promise<void> - 样式加载完成的 Promise
 */
export const preloadConditionalStyles = async (responseText: string): Promise<void> => {
  if (!responseText) return;

  const parser = new DOMParser();
  const newDoc = parser.parseFromString(responseText, "text/html");

  const newStyles = newDoc.querySelectorAll(CONDITIONAL_STYLE_SELECTOR);
  const loadedStyles = new Set(Array.from(document.querySelectorAll(CONDITIONAL_STYLE_SELECTOR), getResourceKey));
  const loadPromises: Promise<void>[] = [];

  newStyles.forEach((el) => {
    const key = getResourceKey(el);
    if (!key || loadedStyles.has(key)) return;
    loadedStyles.add(key);

    if (!el.getAttribute("href")) return;
    const link = el.cloneNode(true) as HTMLLinkElement;
    link.setAttribute("data-swup-preload", "true");

    const loadPromise = new Promise<void>((resolve) => {
      link.onload = () => resolve();
      link.onerror = () => resolve();
      setTimeout(() => resolve(), 5000);
    });

    loadPromises.push(loadPromise);
    document.head.appendChild(link);
  });

  await Promise.all(loadPromises);
};

/**
 * 更新页面的 meta 标签
 *
 * 在 Swup 页面切换后，从新页面 HTML 中提取并更新以下 meta 标签：
 * - description, keywords, author, generator
 * - Open Graph 标签 (og:site_name, og:locale, og:type, og:title, og:description, og:url, og:image, article:*)
 * - Twitter Card 标签 (twitter:card, twitter:title, twitter:description, twitter:image, twitter:creator)
 * - canonical link
 * - JSON-LD 结构化数据脚本
 * - 条件资源 (带 data-swup-conditional 属性的样式和脚本)
 *
 * @param html - Swup 请求得到的新页面 HTML
 */
export const updateMetaTags = (html?: string) => {
  if (!html) return;

  const parser = new DOMParser();
  const newDoc = parser.parseFromString(html, "text/html");

  if (newDoc.documentElement.lang) document.documentElement.lang = newDoc.documentElement.lang;

  // Halo 只在有内容时输出摘要等字段。切页时清理旧值，保留全站验证标签和条件资源。
  const seen = new Set<string>();
  META_SELECTORS.forEach((selector) => {
    document.querySelectorAll(selector).forEach((el) => el.remove());
    newDoc.querySelectorAll(selector).forEach((el) => {
      const key = getMetaKey(el);
      if (seen.has(key)) return;
      seen.add(key);
      document.head.appendChild(el.cloneNode(true));
    });
  });

  updateJsonLdScripts(newDoc);
  updateConditionalResources(newDoc);
};

/**
 * 更新条件资源（样式和脚本）
 *
 * 处理带 data-swup-conditional 属性的 link 和 script 标签
 * 根据 data-swup-conditional 的值来决定是否加载/卸载资源
 *
 * 使用方式：
 * - 在模板中添加带 data-swup-conditional 属性的资源标签
 * - 属性值作为资源的唯一标识，用于匹配和去重
 * - 例如: <link data-swup-conditional="moments" rel="stylesheet" href="...">
 *
 * @param newDoc - 新页面的对象
 */
const updateConditionalResources = (newDoc: Document) => {
  const newPageResources = new Map<string, Element>();

  CONDITIONAL_RESOURCE_SELECTORS.forEach((selector) => {
    newDoc.querySelectorAll(selector).forEach((el) => {
      const key = getResourceKey(el);
      if (key) {
        newPageResources.set(key, el);
      }
    });
  });

  CONDITIONAL_RESOURCE_SELECTORS.forEach((selector) => {
    document.querySelectorAll(selector).forEach((el) => {
      const key = getResourceKey(el);
      if (key && newPageResources.has(key)) {
        el.removeAttribute("data-swup-preload");
        newPageResources.delete(key);
      } else if (key && !el.hasAttribute("data-swup-preload")) {
        if (el.tagName.toLowerCase() === "script") {
          cleanupScriptResource(el);
        }
        el.remove();
      }
    });
  });

  newPageResources.forEach((el) => {
    const clonedEl = el.cloneNode(true) as Element;

    // 对于脚本，需要重新创建以确保执行
    if (clonedEl.tagName.toLowerCase() === "script") {
      const script = document.createElement("script");
      Array.from(clonedEl.attributes).forEach((attr) => {
        script.setAttribute(attr.name, attr.value);
      });
      script.textContent = clonedEl.textContent;
      document.head.appendChild(script);
    } else {
      document.head.appendChild(clonedEl);
    }
  });
};

/**
 * 清理脚本资源可能留下的全局状态
 *
 * @param el - 脚本元素
 */
const cleanupScriptResource = (el: Element) => {
  const cleanupEvent = new CustomEvent("swup:script:cleanup", {
    detail: { src: el.getAttribute("src"), id: el.id },
  });
  document.dispatchEvent(cleanupEvent);
};

/**
 * 更新 JSON-LD 结构化数据脚本
 *
 * @param newDoc - 新页面的文档对象
 */
const updateJsonLdScripts = (newDoc: Document) => {
  // 删除当前页面中未标记 data-swup 的 JSON-LD 脚本（初次加载的）
  document.querySelectorAll('script[type="application/ld+json"]').forEach((el) => {
    if (!el.hasAttribute("data-swup")) {
      el.remove();
    }
  });

  // 删除之前由 Swup 插入的 JSON-LD 脚本
  document.querySelectorAll('script[type="application/ld+json"][data-swup="true"]').forEach((el) => el.remove());

  const newScripts = newDoc.querySelectorAll('script[type="application/ld+json"]');

  // 添加新的 JSON-LD 脚本到 head，并标记为 Swup 插入
  newScripts.forEach((el) => {
    const clonedEl = el.cloneNode(true) as HTMLScriptElement;
    clonedEl.setAttribute("data-swup", "true");
    document.head.appendChild(clonedEl);
  });
};
