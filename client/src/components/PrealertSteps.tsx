import { Barcode, Images, Warehouse } from "lucide-react";
import { BRAND_PALETTE as brand } from "@shared/brandVisuals";

/** 說明既有預報規則，不送出資料，也不取代登入、照片及倉庫驗證。 */
export function PrealertSteps() {
  const steps = [
    { Icon: Barcode, title: "填商品與物流號", text: "商品名稱、數量必填；物流號可先留白，一般未入庫預報可再補。" },
    { Icon: Images, title: "上傳商品照片", text: "商品照片必填，請提供實際商品照，方便倉庫辨識；連結與備註可選填。" },
    { Icon: Warehouse, title: "選倉庫並送出", text: "確認收件地址與會員識別，選擇有效倉庫後送出；資料不足不能完成預報。" },
  ];
  return <section aria-label="包裹預報三步驟" className="rounded-2xl border p-4 sm:p-5" style={{ background: brand.creamSoft, borderColor: brand.border, color: brand.ink }}>
    <h2 className="mb-3 text-base font-bold" style={{ color: brand.blue }}>包裹預報，三步完成</h2>
    <ol className="grid gap-4 sm:grid-cols-3">
      {steps.map(({ Icon, title, text }, index) => <li key={title} className="flex items-start gap-3 sm:block">
        <div className="mb-2 flex shrink-0 items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-full font-bold" style={{ background: brand.cream, color: brand.blue }}>{index + 1}</span><Icon aria-hidden="true" className="h-5 w-5" style={{ color: brand.blue }} /></div>
        <div><h3 className="text-sm font-bold">{title}</h3><p className="mt-1 text-sm leading-6">{text}</p></div>
      </li>)}
    </ol>
  </section>;
}
