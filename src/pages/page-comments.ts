/**
 * 评论墙页面独立入口（自定义页面模板 page_comments.html）
 *
 * Halo 返回的评论正文是原始 HTML，模板只把原文放进隐藏节点；
 * 这里按白名单清洗后再渲染到页面，与官方评论组件、侧边栏最新评论保持同一策略。
 * 同时解析 UA 设备信息，并跟随评论插件公开设置显示 IP 属地 / 设备信息。
 */

import "../styles/comments-wall/main.scss";
import { initFancybox } from "../utils/fancybox";

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "hr",
  "blockquote",
  "pre",
  "code",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "ins",
  "mark",
  "sup",
  "sub",
  "small",
  "span",
  "a",
  "img",
  "figure",
  "figcaption",
  "video",
  "audio",
  "source",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "details",
  "summary",
  "abbr",
  "kbd",
  "cite",
  "q",
  "time",
]);

// 属性白名单：url 类属性另行协议校验，class 仅保留代码语言标记。
const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ["href", "title"],
  img: ["src", "alt"],
  video: ["src", "poster"],
  audio: ["src"],
  source: ["src", "type"],
  code: ["class"],
  th: ["colspan", "rowspan"],
  td: ["colspan", "rowspan"],
  ol: ["start"],
  time: ["datetime"],
};

const URL_ATTRS = new Set(["href", "src", "poster"]);

const parser = new DOMParser();

function safeUrl(value: string | null, allowDataImage = false): string {
  const raw = (value || "").trim();
  if (!raw) return "";
  if (allowDataImage && raw.startsWith("data:image/")) return raw;
  try {
    const url = new URL(raw, window.location.origin);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function buildNode(node: ChildNode): Node | DocumentFragment | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return document.createTextNode(node.textContent || "");
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  if (tag === "script" || tag === "style" || tag === "iframe" || tag === "template") {
    return null;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    const unwrapped = document.createDocumentFragment();
    element.childNodes.forEach((child) => {
      const built = buildNode(child);
      if (built) unwrapped.appendChild(built);
    });
    return unwrapped;
  }

  const el = document.createElement(tag);
  (ALLOWED_ATTRS[tag] || []).forEach((name) => {
    if (!element.hasAttribute(name)) return;
    const value = element.getAttribute(name);
    if (URL_ATTRS.has(name)) {
      const safe = safeUrl(value, tag === "img");
      if (!safe) return;
      el.setAttribute(name, safe);
    } else if (name === "class") {
      const cls = String(value)
        .split(/\s+/)
        .filter((item) => /^language-[\w-]+$/.test(item))
        .join(" ");
      if (cls) el.setAttribute("class", cls);
    } else {
      el.setAttribute(name, value || "");
    }
  });

  if (tag === "a") el.setAttribute("rel", "nofollow noopener noreferrer");
  if (tag === "img") {
    el.setAttribute("loading", "lazy");
    el.setAttribute("decoding", "async");
  }
  if (tag === "video") {
    (el as HTMLVideoElement).controls = true;
    (el as HTMLVideoElement).preload = "metadata";
    el.setAttribute("playsinline", "");
  }
  if (tag === "audio") {
    (el as HTMLAudioElement).controls = true;
  }

  element.childNodes.forEach((child) => {
    const built = buildNode(child);
    if (built) el.appendChild(built);
  });
  return el;
}

function markImageLoaded(img: HTMLImageElement) {
  if (img.complete) {
    img.classList.add("loaded");
    return;
  }
  img.addEventListener("load", () => img.classList.add("loaded"), { once: true });
  img.addEventListener("error", () => img.classList.add("loaded"), { once: true });
}

function renderContent(target: HTMLElement, raw: string) {
  const parsed = parser.parseFromString(raw || "", "text/html");
  const fragment = document.createDocumentFragment();
  parsed.body.childNodes.forEach((child) => {
    const built = buildNode(child);
    if (built) fragment.appendChild(built);
  });
  target.replaceChildren(fragment);
  target.querySelectorAll("img").forEach((img) => markImageLoaded(img as HTMLImageElement));
}

function detectClient(ua: string): string {
  if (!ua) return "";
  const os = /Windows NT/i.test(ua)
    ? "Windows"
    : /iPhone|iPad|iPod/i.test(ua)
      ? "iOS"
      : /Mac OS X/i.test(ua)
        ? "macOS"
        : /Android/i.test(ua)
          ? "Android"
          : /HarmonyOS|OpenHarmony/i.test(ua)
            ? "HarmonyOS"
            : /CrOS/i.test(ua)
              ? "Chrome OS"
              : /Linux/i.test(ua)
                ? "Linux"
                : "";

  const browsers: Array<[RegExp, string]> = [
    [/HuaweiBrowser\/(\d+)/i, "Huawei Browser"],
    [/MiuiBrowser\/(\d+)/i, "MIUI Browser"],
    [/Edg(?:e|A|iOS)?\/(\d+)/i, "Edge"],
    [/OPR\/(\d+)/i, "Opera"],
    [/Firefox\/(\d+)/i, "Firefox"],
    [/FxiOS\/(\d+)/i, "Firefox"],
    [/CriOS\/(\d+)/i, "Chrome"],
    [/Chrome\/(\d+)/i, "Chrome"],
    [/Version\/(\d+).*Safari/i, "Safari"],
  ];

  let browser = "";
  for (const [re, name] of browsers) {
    const match = ua.match(re);
    if (match) {
      browser = match[1] ? `${name} ${match[1]}` : name;
      break;
    }
  }

  return [os, browser].filter(Boolean).join(" · ");
}

interface CommentPluginConfig {
  basic?: {
    showIpLocation?: boolean;
    showCommenterDevice?: boolean;
  };
}

function initCommentsWall() {
  const walls = document.querySelectorAll<HTMLElement>(".comments-wall:not([data-comments-ready])");
  if (!walls.length) return;

  walls.forEach((wall) => {
    wall.setAttribute("data-comments-ready", "");

    wall.querySelectorAll<HTMLElement>(".comments-wall__content").forEach((box) => {
      const rawEl = box.querySelector<HTMLElement>(".comments-wall__raw");
      const target = box.querySelector<HTMLElement>(".comments-wall__rendered");
      if (rawEl && target) renderContent(target, rawEl.textContent || "");
    });

    wall.querySelectorAll<HTMLElement>("[data-ua]").forEach((chip) => {
      const label = detectClient(chip.getAttribute("data-ua") || "");
      const text = chip.querySelector<HTMLElement>(".comments-wall__device-text");
      if (label && text) {
        text.textContent = label;
      } else {
        chip.remove();
      }
    });

    // IP 属地 / 设备信息是否展示跟随评论插件设置；插件未安装或请求失败时保持隐藏
    const configUrl = wall.getAttribute("data-comment-config");
    if (!configUrl) return;

    fetch(configUrl, { headers: { Accept: "application/json" } })
      .then((response) => (response.ok ? response.json() : null))
      .then((config: CommentPluginConfig | null) => {
        const basic = config?.basic;
        if (!basic) return;
        wall.querySelectorAll<HTMLElement>('[data-plugin-setting="ipLocation"]').forEach((chip) => {
          chip.hidden = !basic.showIpLocation;
        });
        wall.querySelectorAll<HTMLElement>('[data-plugin-setting="device"]').forEach((chip) => {
          chip.hidden = !basic.showCommenterDevice;
        });
      })
      .catch(() => {});
  });

  // 正文在页面初始化后异步注入，需要重新绑定灯箱（已绑定的图片会跳过）
  if (window.themeConfig?.custom?.enable_fancybox !== true) void initFancybox().catch(() => {});
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initCommentsWall, { once: true });
} else {
  initCommentsWall();
}

// 支持 Swup 页面切换后的重新初始化
window.addEventListener("swup:success", initCommentsWall);
