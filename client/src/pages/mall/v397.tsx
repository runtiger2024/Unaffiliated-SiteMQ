import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import type {
  DeliveryMode,
  MallOrderItemDTO,
  MallProductDTO,
  MallSkuDTO,
} from "@shared/mall";
import type { MallPriceDTO } from "@shared/mallV397Pricing";
import type { MallItemProgressStatus } from "@shared/mallV397Lifecycle";
import { Button } from "@/components/ui/button";
import { dateText, imageUrl, money, minimumPrice } from "./helpers";
import { Photo } from "./components";

export function skuPricing(sku: MallSkuDTO, mode: DeliveryMode) {
  return mode === "WAREHOUSE" ? sku.warehousePricing : sku.directPricing;
}
/** Never recompute a promotion in the browser or manufacture a crossed-out price. */
export function Price({
  pricing,
  amount,
  suffix = "",
}: {
  pricing?: MallPriceDTO | null;
  amount: string;
  suffix?: string;
}) {
  const active =
    !!pricing?.promotion &&
    pricing.salePrice !== null &&
    pricing.effectivePrice === amount;
  return (
    <span className="mall-price-detail">
      {active && pricing.originalPrice !== amount && (
        <del className="mall-original-price" aria-label="原價">
          {money(pricing.originalPrice)}
        </del>
      )}
      <strong className="mall-price">
        {active && <small className="mall-promotion-label">活動價 </small>}
        {money(amount)}
        {suffix}
      </strong>
      {active && (
        <small className="mall-promotion-period">
          活動至 {dateText(pricing.promotion!.endsAt)}（台灣時間）
        </small>
      )}
    </span>
  );
}
export function SkuPrice({
  sku,
  mode,
}: {
  sku: MallSkuDTO;
  mode: DeliveryMode;
}) {
  const pricing = skuPricing(sku, mode);
  return (
    <Price
      pricing={pricing}
      amount={
        pricing?.effectivePrice ??
        (mode === "WAREHOUSE" ? sku.warehousePrice : sku.directPrice)
      }
    />
  );
}
export function StartingPrice({
  product,
  mode,
}: {
  product: MallProductDTO;
  mode: DeliveryMode;
}) {
  const server =
    mode === "WAREHOUSE" ? product.fromWarehousePrice : product.fromDirectPrice;
  const amount = server === undefined ? minimumPrice(product, mode) : server;
  if (amount === null) return <span>暫無可售規格</span>;
  const pricing = product.skus
    .filter(s => s.isActive)
    .map(s => skuPricing(s, mode))
    .find(p => p?.effectivePrice === amount);
  return <Price amount={amount} pricing={pricing} suffix=" 起" />;
}

const labels: Record<MallItemProgressStatus, string> = {
  ORDERED: "已下單",
  MAKING: "製作中",
  CHINA_IN_TRANSIT: "派送中（中國）",
  WAREHOUSE_ARRIVED: "已送達（物流倉）",
  DIRECT_TW_IN_TRANSIT: "直送台灣派送中",
  DELIVERED_TW: "台灣已送達",
};
export function ItemProgress({ item }: { item: MallOrderItemDTO }) {
  const p = item.progress;
  const path: MallItemProgressStatus[] =
    item.deliveryMode === "WAREHOUSE"
      ? ["ORDERED", "MAKING", "CHINA_IN_TRANSIT", "WAREHOUSE_ARRIVED"]
      : ["ORDERED", "MAKING", "DIRECT_TW_IN_TRANSIT", "DELIVERED_TW"];
  if (!p?.status || !path.includes(p.status))
    return (
      <p className="text-sm text-muted-foreground">
        歷史貨態未提供；
        {item.fulfilledAt
          ? `已出貨：${dateText(item.fulfilledAt)}`
          : "待安排出貨"}
      </p>
    );
  const times = {
    ORDERED: p.orderedAt,
    MAKING: p.makingAt,
    CHINA_IN_TRANSIT: p.chinaInTransitAt,
    WAREHOUSE_ARRIVED: p.warehouseArrivedAt,
    DIRECT_TW_IN_TRANSIT: p.directTwInTransitAt,
    DELIVERED_TW: p.deliveredTwAt,
  };
  return (
    <div
      className="mall-item-progress"
      aria-label={`${item.snapshot.productName} 貨態`}
    >
      <p className="font-semibold">目前：{labels[p.status]}</p>
      <ol>
        {path.map(status => (
          <li
            key={status}
            aria-current={p.status === status ? "step" : undefined}
          >
            <span>{labels[status]}</span>
            <small>
              {times[status] ? dateText(times[status]) : "尚無時間紀錄"}
            </small>
          </li>
        ))}
      </ol>
      {item.deliveryMode === "WAREHOUSE" && (
        <p className="text-sm">
          {p.warehouseScannedAt
            ? `物流倉已掃碼入庫：${dateText(p.warehouseScannedAt)}`
            : "尚無物流倉掃碼入庫紀錄"}<UiText id="copy.7b9522d56b6799b80490" fallback={"。中國到倉不等於掃碼入庫或台灣收貨完成。"} /></p>
      )}
    </div>
  );
}

export function ImageLightbox({
  images,
  index,
  alt,
  onIndex,
  onClose,
}: {
  images: readonly string[];
  index: number;
  alt: string;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [original, setOriginal] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const latestClose = useRef(onClose);
  latestClose.current = onClose;
  useEffect(() => {setZoom(1);setOriginal(false);}, [index, images]);
  useEffect(() => {
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const siblings: { node: HTMLElement; inert: boolean }[] = [];
    let branch: HTMLElement | null = dialog.current;
    while (branch?.parentElement) {
      for (const node of Array.from(branch.parentElement.children)) {
        if (node !== branch && node instanceof HTMLElement) {
          siblings.push({ node, inert: node.inert });
          node.inert = true;
        }
      }
      branch = branch.parentElement;
      if (branch === document.body) break;
    }
    close.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        latestClose.current();
      }
      if (event.key !== "Tab") return;
      const buttons = Array.from(
        dialog.current?.querySelectorAll<HTMLButtonElement>(
          "button:not(:disabled)"
        ) ?? []
      );
      const first = buttons[0],
        last = buttons.at(-1);
      if (!first || !last) return;
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          !dialog.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          !dialog.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.body.style.overflow = previousOverflow;
      siblings.forEach(({ node, inert }) => {
        node.inert = inert;
      });
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  const source = imageUrl(images[index]);
  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={`${alt} 圖片檢視器`}
      className="mall-lightbox mall-theme"
    >
      <div className="mall-lightbox-toolbar">
        <p>
          {alt} · {index + 1}/{images.length} ·{" "}
          <span aria-live="polite">{zoom * 100}%</span>
        </p>
        <Button ref={close} onClick={onClose} aria-label="關閉圖片檢視器">
          關閉
        </Button>
      </div>
      <div className="mall-lightbox-viewport">
        <div
          style={{ transform: `scale(${zoom})`, transformOrigin: "top left" }}
        >
          <Photo
            url={source}
            tier={original ? "original" : "large"}
            alt={`${alt} 圖片 ${index + 1}`}
            className="mall-lightbox-image"
          />
        </div>
      </div>
      <div className="mall-lightbox-actions">
        <Button onClick={()=>setOriginal(true)} disabled={original}>查看原始照片</Button>
        <Button
          onClick={() => onIndex((index + images.length - 1) % images.length)}
          disabled={images.length < 2}
          aria-label="上一張圖片"
        >
          上一張
        </Button>
        <Button
          onClick={() => setZoom(z => Math.max(1, z - 1))}
          disabled={zoom === 1}
          aria-label="縮小圖片"
        >
          縮小
        </Button>
        <Button onClick={() => setZoom(1)} aria-label="回復圖片100%">
          回復 100%
        </Button>
        <Button
          onClick={() => setZoom(z => Math.min(4, z + 1))}
          disabled={zoom === 4}
          aria-label="放大圖片"
        >
          放大
        </Button>
        <Button
          onClick={() => onIndex((index + 1) % images.length)}
          disabled={images.length < 2}
          aria-label="下一張圖片"
        >
          下一張
        </Button>
      </div>
    </div>
  );
}
