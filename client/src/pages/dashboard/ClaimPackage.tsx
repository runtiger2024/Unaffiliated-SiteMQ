import { UiText } from "@/components/UiText";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  PackageSearch, Search, Loader2, CheckCircle2, AlertCircle, Package, ArrowRight,
  Info,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function ClaimPackage() {
  return (
    <UserDashboardLayout>
      <ClaimPackageContent />
    </UserDashboardLayout>
  );
}

type PkgResult = {
  id: number;
  trackingNumber: string;
  productName: string;
  quantity: number;
  weight?: number | null;
  createdAt?: Date | null;
  [key: string]: unknown;
};

function ClaimPackageContent() {
  const { t } = useLanguage();
  const utils = trpc.useUtils();

  // Step 1: Search
  const [trackingInput, setTrackingInput] = useState("");
  const [searchTracking, setSearchTracking] = useState("");
  const [searchEnabled, setSearchEnabled] = useState(false);

  // Step 2: Claim info form
  const [selectedPkg, setSelectedPkg] = useState<PkgResult | null>(null);
  const [claimedPkgId, setClaimedPkgId] = useState<number | null>(null);
  const [productName, setProductName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [productUrl, setProductUrl] = useState("");
  const [modelNumber, setModelNumber] = useState("");
  const [spec, setSpec] = useState("");
  const [billingCategory, setBillingCategory] = useState<"general" | "special_a" | "special_b" | "special_c">("general");
  const [note, setNote] = useState("");

  const [step, setStep] = useState<"search" | "submit_info" | "done">("search");

  const { data: searchResults = [], isLoading: searching } = trpc.packages.searchUnclaimed.useQuery(
    { trackingNumber: searchTracking },
    { enabled: searchEnabled && searchTracking.length > 0 }
  ) as { data: PkgResult[]; isLoading: boolean };

  const claimMutation = trpc.packages.claim.useMutation({
    onSuccess: (_, vars) => {
      toast.success("包裹認領成功！請補充商品資訊以完成認領流程。");
      setClaimedPkgId(vars.packageId);
      setProductName(selectedPkg?.productName || "");
      setStep("submit_info");
      utils.packages.searchUnclaimed.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const submitInfoMutation = trpc.packages.submitClaimInfo.useMutation({
    onSuccess: () => {
      toast.success("商品資訊已提交，等待管理員審核計費類型後即可建立集運單。");
      setStep("done");
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSearch = () => {
    const trimmed = trackingInput.trim();
    if (!trimmed) { toast.error("請輸入物流編號"); return; }
    setSearchTracking(trimmed);
    setSearchEnabled(true);
    setSelectedPkg(null);
    setStep("search");
  };

  const handleClaim = (pkg: PkgResult) => {
    setSelectedPkg(pkg);
    claimMutation.mutate({
      packageId: pkg.id,
      origin: window.location.origin,
    });
  };

  const handleSubmitInfo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimedPkgId) return;
    if (!productName.trim()) { toast.error("請填寫商品名稱"); return; }
    submitInfoMutation.mutate({
      packageId: claimedPkgId,
      productName: productName.trim(),
      quantity: parseInt(quantity) || 1,
      productUrl: productUrl.trim() || undefined,
      modelNumber: modelNumber.trim() || undefined,
      spec: spec.trim() || undefined,
      billingCategory,
      note: note.trim() || undefined,
      origin: window.location.origin,
    });
  };

  const resetAll = () => {
    setStep("search");
    setTrackingInput("");
    setSearchTracking("");
    setSearchEnabled(false);
    setSelectedPkg(null);
    setClaimedPkgId(null);
    setProductName("");
    setQuantity("1");
    setProductUrl("");
    setModelNumber("");
    setSpec("");
    setBillingCategory("general");
    setNote("");
  };

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <PackageSearch className="h-6 w-6 text-primary" />
          包裹認領
        </h1>
        <p className="text-muted-foreground text-sm mt-1"><UiText id="copy.362f20e1393115db5f0d" fallback={"輸入完整物流編號搜尋倉庫中的無主包裹，確認後提交商品資訊完成認領。"} /></p>
      </div>

      {/* Info banner */}
      <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 text-blue-700 text-sm">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          <p className="font-medium">認領流程說明</p>
          <ol className="mt-1 space-y-0.5 text-xs list-decimal list-inside">
            <li><UiText id="copy.1f41e2889420b07692e5" fallback={"輸入完整物流編號搜尋無主包裹"} /></li>
            <li><UiText id="copy.9036acb1b0b8ac2c993f" fallback={"確認是您的包裹後點擊「認領此包裹」"} /></li>
            <li><UiText id="copy.7b79801deea8eeef14bb" fallback={"補充商品資訊（商品名稱、計費類型等）"} /></li>
            <li><UiText id="copy.88210ab45f4cbcbf9bf2" fallback={"等待管理員審核，通過後可建立集運單"} /></li>
          </ol>
        </div>
      </div>

      {/* Step 1: Search */}
      {step === "search" && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold">1</span>
              搜尋包裹
            </CardTitle>
            <CardDescription><UiText id="copy.e80c7fef24dd99ffd516" fallback={"請輸入完整的物流追蹤編號（如：SF1234567890）"} /></CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2">
              <Input
                placeholder="輸入完整物流編號..."
                value={trackingInput}
                onChange={(e) => setTrackingInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                className="font-mono"
              />
              <Button onClick={handleSearch} disabled={searching} className="shrink-0 gap-1">
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                搜尋
              </Button>
            </div>

            {/* Search results */}
            {searchEnabled && !searching && searchResults.length > 0 && (
              <div className="mt-4 space-y-3">
                <p className="text-sm text-muted-foreground">找到 {searchResults.length} 個符合的無主包裹：</p>
                {searchResults.map((pkg) => (
                  <div key={pkg.id} className="p-4 rounded-lg border bg-card">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                          <Package className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium text-sm">{pkg.productName || "未知商品"}</p>
                          <p className="text-xs text-muted-foreground font-mono mt-0.5">{pkg.trackingNumber}</p>
                          {pkg.weight && (
                            <p className="text-xs text-muted-foreground mt-0.5">重量：{pkg.weight} kg</p>
                          )}
                          {pkg.createdAt && (
                            <p className="text-xs text-muted-foreground mt-0.5">
                              到倉日期：{new Date(pkg.createdAt).toLocaleDateString("zh-TW")}
                            </p>
                          )}
                        </div>
                      </div>
                      <Badge variant="secondary" className="shrink-0">無主包裹</Badge>
                    </div>
                    <div className="mt-3 pt-3 border-t">
                      <Button
                        onClick={() => handleClaim(pkg)}
                        disabled={claimMutation.isPending}
                        className="w-full gap-1"
                        size="sm"
                      >
                        {claimMutation.isPending && selectedPkg?.id === pkg.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        認領此包裹
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {searchEnabled && !searching && searchResults.length === 0 && searchTracking && (
              <div className="mt-4 flex items-center gap-2 p-3 rounded-lg bg-muted text-muted-foreground text-sm">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <p><UiText id="copy.46f619e99e59d7d80545" fallback={"找不到符合此物流編號的無主包裹。請確認編號是否正確，或聯絡客服協助。"} /></p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 2: Submit Info */}
      {step === "submit_info" && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold">2</span>
              補充商品資訊
            </CardTitle>
            <CardDescription><UiText id="copy.8944dbd34d52ac0b2dc3" fallback={"請填寫商品詳細資訊，以便管理員審核計費類型"} /></CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitInfo} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 space-y-1.5">
                  <Label>商品名稱 <span className="text-destructive">*</span></Label>
                  <Input
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="例：木製餐桌"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>數量</Label>
                  <Input
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>計費類型 <span className="text-destructive">*</span></Label>
                  <Select value={billingCategory} onValueChange={(v) => setBillingCategory(v as "general" | "special_a" | "special_b" | "special_c")}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="general">一般傢俱</SelectItem>
                      <SelectItem value="special_a">特殊傢俱 A</SelectItem>
                      <SelectItem value="special_b">特殊傢俱 B</SelectItem>
                      <SelectItem value="special_c">特殊傢俱 C（電器類）</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-2 space-y-1.5">
                  <Label>商品連結</Label>
                  <Input
                    value={productUrl}
                    onChange={(e) => setProductUrl(e.target.value)}
                    placeholder="https://..."
                    type="url"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>型號</Label>
                  <Input
                    value={modelNumber}
                    onChange={(e) => setModelNumber(e.target.value)}
                    placeholder="型號 / 貨號"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>規格</Label>
                  <Input
                    value={spec}
                    onChange={(e) => setSpec(e.target.value)}
                    placeholder="顏色、尺寸等"
                  />
                </div>
                <div className="col-span-2 space-y-1.5">
                  <Label>備註</Label>
                  <Textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="其他補充說明..."
                    rows={3}
                  />
                </div>
              </div>
              <Button type="submit" disabled={submitInfoMutation.isPending} className="w-full gap-1">
                {submitInfoMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                提交商品資訊
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Done */}
      {step === "done" && (
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col items-center gap-4 py-6 text-center">
              <div className="h-16 w-16 rounded-full bg-emerald-100 flex items-center justify-center">
                <CheckCircle2 className="h-8 w-8 text-emerald-600" />
              </div>
              <div>
                <h3 className="text-lg font-semibold">認領申請已提交！</h3>
                <p className="text-sm text-muted-foreground mt-1"><UiText id="copy.ea8ed9e3e3d8b502d657" fallback={"管理員將審核您提交的商品資訊與計費類型，審核通過後您可在「我的包裹」頁面查看並建立集運單。"} /></p>
              </div>
              <Button variant="outline" onClick={resetAll}>
                認領另一個包裹
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
