function updateImageState(this: HTMLImageElement) {
  if (
    !this.naturalWidth &&
    this.matches(".article-card .article-cover[srcset]") &&
    this.getAttribute("src") &&
    this.currentSrc !== this.src
  ) {
    // 宽度描述符会让浏览器忽略 src。移除 srcset 后只回退一次，等待原图加载结束。
    this.classList.remove("loaded");
    this.removeAttribute("srcset");
    return;
  }
  this.classList.add("loaded");
}

export const initImageLoaded = () => {
  document.querySelectorAll("img").forEach((img) => {
    // 屏幕尺寸变化时，已加载的封面仍可能切换缩略图。Swup 重入时复用同一监听器。
    if (!img.complete || img.srcset) {
      img.addEventListener("load", updateImageState);
      img.addEventListener("error", updateImageState);
    }
    if (img.complete) updateImageState.call(img);
  });
};

export const initImageCaption = () => {
  if (!window.themeConfig?.custom?.img_alt) return;

  const article = document.querySelector(".article");
  if (!article) return;

  const images = article.querySelectorAll("img");
  if (!images.length) return;

  images.forEach((img) => {
    const alt = img.alt?.trim();
    if (!alt) return;

    if (img.closest(".c-pic, [data-type='gallery']")) return;

    const blacklist = window.themeConfig?.custom?.caption_blacklist || [];
    const isBlacklisted = blacklist.some((item) => {
      const className = item?.class_name || item?.realNode?.class_name;
      return className && img.classList.contains(className);
    });
    if (isBlacklisted) return;

    const figure = img.closest("figure");
    if (figure?.querySelector("figcaption")) return;

    const caption = document.createElement("figcaption");
    caption.textContent = alt;

    if (figure) {
      figure.classList.add("img-caption");
      figure.appendChild(caption);
    } else {
      const wrapper = document.createElement("figure");
      wrapper.className = "img-caption";
      img.parentNode?.insertBefore(wrapper, img);
      wrapper.append(img, caption);
    }
  });
};
