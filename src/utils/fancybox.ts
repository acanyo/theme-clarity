const fancyboxOptions = {
  Hash: false,
  Thumbs: { showOnStart: true },
  Toolbar: {
    display: {
      left: ["infobar"],
      middle: ["zoomIn", "zoomOut", "toggle1to1", "rotateCCW", "rotateCW", "flipX", "flipY"],
      right: ["slideshow", "thumbs", "close"],
    },
  },
};

const excludeClasses = ["logo", "avatar", "emoji", "icon", "no-lightbox"];

function shouldExclude(img: HTMLImageElement): boolean {
  return excludeClasses.some((cls) => img.classList.contains(cls));
}

export async function initFancybox() {
  await import("@fancyapps/ui/dist/fancybox/fancybox.css");
  const { Fancybox } = await import("@fancyapps/ui");
  Fancybox.destroy();

  const selectors = [
    ".article img",
    ".moment-media img",
    ".moment-text img",
    ".comment-content img",
    ".comments-wall__rendered img",
    ".link-info img",
    ".gallery-item img",
    ".shop-product-gallery img[data-zoomable]",
    ".shop-order-item__image",
  ];

  const allImages: HTMLImageElement[] = [];

  selectors.forEach((sel) => {
    document.querySelectorAll(sel).forEach((img) => {
      const imgEl = img as HTMLImageElement;
      if (shouldExclude(imgEl)) return;
      if (!allImages.includes(imgEl)) {
        allImages.push(imgEl);
      }
    });
  });

  allImages.forEach((img) => {
    // 多次初始化时跳过已绑定的图片，避免重复注册 click 导致灯箱被打开两次
    if (img.dataset.fancyboxBound === "1") return;
    img.dataset.fancyboxBound = "1";
    img.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const items = allImages.map((el) => ({
        src: el.getAttribute("src") || el.src,
        type: "image" as const,
      }));
      Fancybox.show(items, {
        ...fancyboxOptions,
        startIndex: allImages.indexOf(img),
      } as any);
    });
  });
}
