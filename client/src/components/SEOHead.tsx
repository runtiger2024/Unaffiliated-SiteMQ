import { useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { UI_TEXT_DEFAULT_IDS } from "@shared/uiTextDefaultIds";

interface SEOHeadProps {
  title?: string;
  description?: string;
  keywords?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogUrl?: string;
  canonical?: string;
}

/**
 * SEOHead - 動態更新頁面的 meta tags
 * 在每個頁面組件中使用此組件來設定 SEO 相關的 meta 資訊
 */
export default function SEOHead({
  title,
  description: defaultDescription,
  keywords,
  ogTitle,
  ogDescription,
  ogImage,
  ogUrl,
  canonical,
}: SEOHeadProps) {
  const content = trpc.public.uiText.useQuery(undefined, {
    retry: false,
    staleTime: 60000,
    refetchOnWindowFocus: true,
  });
  const descriptionId = UI_TEXT_DEFAULT_IDS[defaultDescription ?? ""];
  const description = descriptionId
    ? (content.data?.entries.find(entry => entry.id === descriptionId)?.body ??
      defaultDescription)
    : defaultDescription;
  useEffect(() => {
    // Update document title
    if (title) {
      document.title = title.includes("小跑豬")
        ? title
        : `${title} | 小跑豬海運`;
    }

    // Helper to set or create meta tag
    const setMeta = (name: string, content: string, property?: boolean) => {
      const attr = property ? "property" : "name";
      let el = document.querySelector(
        `meta[${attr}="${name}"]`
      ) as HTMLMetaElement;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, name);
        document.head.appendChild(el);
      }
      el.content = content;
    };

    if (description !== undefined) setMeta("description", description);
    if (keywords) setMeta("keywords", keywords);
    if (ogTitle || title) setMeta("og:title", ogTitle || title || "", true);
    if (ogDescription !== undefined || description !== undefined)
      setMeta("og:description", ogDescription ?? description ?? "", true);
    if (ogImage) setMeta("og:image", ogImage, true);
    if (ogUrl) setMeta("og:url", ogUrl, true);

    // Twitter Card
    if (ogTitle || title) setMeta("twitter:title", ogTitle || title || "");
    if (ogDescription !== undefined || description !== undefined)
      setMeta("twitter:description", ogDescription ?? description ?? "");
    if (ogImage) setMeta("twitter:image", ogImage);

    // Canonical link
    if (canonical) {
      let link = document.querySelector(
        'link[rel="canonical"]'
      ) as HTMLLinkElement;
      if (!link) {
        link = document.createElement("link");
        link.rel = "canonical";
        document.head.appendChild(link);
      }
      link.href = canonical;
    }
  }, [
    title,
    description,
    keywords,
    ogTitle,
    ogDescription,
    ogImage,
    ogUrl,
    canonical,
  ]);

  return null;
}
