import { UiText } from "@/components/UiText";
import { BRAND_PALETTE as brand } from "@shared/brandVisuals";

export function MeasurementGuide({ kind = "furniture" }: { kind?: "furniture" | "sea" } = {}) {
  const sea = kind === "sea";
  return <section aria-label={sea ? "海快最後外箱量測圖解" : "家具每個分箱量測圖解"} className="rounded-2xl border p-4" style={{ background: brand.blueTint, borderColor: brand.border, color: brand.ink }}>
    <h2 className="text-base font-bold" style={{ color: brand.blue }}>{sea ? "量最後出貨包，不是包內商品" : "每個分箱，分別量測"}</h2>
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <svg viewBox="0 0 320 220" className="w-full max-w-[300px] shrink-0" role="img" aria-label="箱體尺寸：L 長為底面左右，W 寬為底面前後，H 高為垂直上下，單位 cm">
        <path d="M65 80 L170 80 L225 42 L120 42 Z" fill={brand.cream} stroke={brand.blue} strokeWidth="2" />
        <path d="M65 80 L170 80 L170 160 L65 160 Z" fill={brand.creamSoft} stroke={brand.blue} strokeWidth="2" />
        <path d="M170 80 L225 42 L225 122 L170 160 Z" fill={brand.border} stroke={brand.blue} strokeWidth="2" />
        <g stroke={brand.blue} strokeWidth="2" fill="none">
          <path d="M65 183 H170 M65 177 V189 M170 177 V189" />
          <path d="M243 42 V122 M237 42 H249 M237 122 H249" data-axis="H" />
          <path d="M177 67 L225 29 M173 63 L181 71 M221 25 L229 33" />
        </g>
        <g fill={brand.blue} fontSize="15" fontWeight="700"><text x="80" y="207">L 長（cm）</text><text x="251" y="79">H 高</text><text x="251" y="100">（cm）</text><text x="143" y="20">W 寬（cm）</text></g>
      </svg>
      <div className="space-y-2 text-sm leading-6">
        <p><strong><UiText id="copy.991d1ef6cd332ff1f8df" fallback={"L 長、W 寬、H 高，皆填 cm；H 是垂直高度。"} /></strong><UiText id="copy.234ed421314f23832d97" fallback={"量外箱最外緣，重量填 kg。"} /></p>
        <p>{sea ? "海快請量最後完成打包的外箱，秤含外箱與包材的整包實重；包內商品規格／來源箱尺寸不能當作最後外箱。材積重是 kg，外箱材數是材，兩者不同。" : "家具拆成多箱時逐箱輸入；同規格可填箱數。單箱材數先依適用規則無條件進位，再乘箱數；材積費（材）與重量費（kg）比較的是費用，不是兩個數量。"}</p>
        <p>{sea ? "填寫包內商品 → 分配打包外箱 → 量外箱尺寸與含包材總重 → 確認派送並取得預估。" : "量每箱尺寸／實重 → 選類別與分箱 → 確認派送並取得預估。"}<UiText id="copy.17c1dcd18ebfde5187a9" fallback={"實際費用須倉庫量測核對。"} /></p>
      </div>
    </div>
  </section>;
}
