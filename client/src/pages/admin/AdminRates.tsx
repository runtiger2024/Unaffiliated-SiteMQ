import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DollarSign, Save, Loader2, Info, RefreshCw } from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";

export default function AdminRates() {
  return <AdminDashboardLayout><AdminRatesContent /></AdminDashboardLayout>;
}

interface RateConfig {
  seaFreight: {
    GENERAL: number;
    SPECIAL_A: number;
    SPECIAL_B: number;
    SPECIAL_C: number;
  };
  constants: {
    EXCHANGE_RATE_RMB_TWD: number;
    PROCUREMENT_SERVICE_FEE_RATE: number;
    MIN_CHARGE_CBM: number;
  };
  destinations: Record<string, { label: string; surcharge: number }>;
}

function AdminRatesContent() {
  const utils = trpc.useUtils();
  const { data: configData, isLoading } = trpc.calculator.config.useQuery();
  const upsertSetting = trpc.admin.settings.upsert.useMutation({
    onSuccess: () => {
      toast.success("費率設定已儲存");
      utils.calculator.config.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const [rates, setRates] = useState<RateConfig>({
    seaFreight: { GENERAL: 6500, SPECIAL_A: 8000, SPECIAL_B: 10000, SPECIAL_C: 12000 },
    constants: { EXCHANGE_RATE_RMB_TWD: 4.55, PROCUREMENT_SERVICE_FEE_RATE: 0.1, MIN_CHARGE_CBM: 1 },
    destinations: {
      TAOYUAN: { label: "桃園", surcharge: 0 },
      TAIPEI: { label: "台北", surcharge: 500 },
      HSINCHU: { label: "新竹", surcharge: 500 },
      TAICHUNG: { label: "台中", surcharge: 1000 },
      TAINAN: { label: "台南", surcharge: 1500 },
      KAOHSIUNG: { label: "高雄", surcharge: 2000 },
    },
  });

  useEffect(() => {
    if (configData?.rates) {
      const r = configData.rates as any;
      setRates({
        seaFreight: r.seaFreight ?? rates.seaFreight,
        constants: r.constants ?? rates.constants,
        destinations: r.destinations ?? rates.destinations,
      });
    }
  }, [configData]);

  const handleSave = () => {
    upsertSetting.mutate({
      key: "shipping_rates",
      value: JSON.stringify(rates),
    });
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <DollarSign className="h-6 w-6 text-primary" /> 費率管理
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            管理海運運費費率、匯率和配送附加費
          </p>
        </div>
        <Button onClick={handleSave} disabled={upsertSetting.isPending} className="gap-2">
          {upsertSetting.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          儲存設定
        </Button>
      </div>

      {/* Sea Freight Rates */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">海運運費費率 (TWD/CBM)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Object.entries(rates.seaFreight).map(([key, val]) => {
              const labels: Record<string, string> = {
                GENERAL: "一般傢俱",
                SPECIAL_A: "特殊傢俱 A",
                SPECIAL_B: "特殊傢俱 B",
                SPECIAL_C: "特殊傢俱 C",
              };
              return (
                <div key={key}>
                  <Label className="text-xs text-muted-foreground">{labels[key] || key}</Label>
                  <div className="relative mt-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">NT$</span>
                    <Input
                      type="number"
                      value={val}
                      onChange={(e) => setRates({ ...rates, seaFreight: { ...rates.seaFreight, [key]: Number(e.target.value) } })}
                      className="pl-10"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Constants */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">系統常數</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label className="text-xs text-muted-foreground">RMB → TWD 匯率</Label>
              <Input
                type="number"
                step="0.01"
                value={rates.constants.EXCHANGE_RATE_RMB_TWD}
                onChange={(e) => setRates({ ...rates, constants: { ...rates.constants, EXCHANGE_RATE_RMB_TWD: Number(e.target.value) } })}
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">代購服務費率</Label>
              <div className="relative mt-1">
                <Input
                  type="number"
                  step="0.01"
                  value={rates.constants.PROCUREMENT_SERVICE_FEE_RATE}
                  onChange={(e) => setRates({ ...rates, constants: { ...rates.constants, PROCUREMENT_SERVICE_FEE_RATE: Number(e.target.value) } })}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  ({(rates.constants.PROCUREMENT_SERVICE_FEE_RATE * 100).toFixed(0)}%)
                </span>
              </div>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">最低計費 CBM</Label>
              <Input
                type="number"
                step="0.1"
                value={rates.constants.MIN_CHARGE_CBM}
                onChange={(e) => setRates({ ...rates, constants: { ...rates.constants, MIN_CHARGE_CBM: Number(e.target.value) } })}
                className="mt-1"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Destination Surcharges */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">配送地區附加費</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Object.entries(rates.destinations).map(([key, dest]) => (
              <div key={key} className="flex items-center gap-3 p-3 rounded-lg border bg-muted/20">
                <span className="text-sm font-medium w-16">{dest.label}</span>
                <div className="flex-1">
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">+NT$</span>
                    <Input
                      type="number"
                      value={dest.surcharge}
                      onChange={(e) => setRates({
                        ...rates,
                        destinations: {
                          ...rates.destinations,
                          [key]: { ...dest, surcharge: Number(e.target.value) },
                        },
                      })}
                      className="pl-12 h-8 text-sm"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="flex items-start gap-2 p-4 rounded-lg bg-blue-50 text-blue-700 text-sm">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          <p className="font-medium">費率說明</p>
          <p className="text-xs mt-1">
            海運運費 = 材積(CBM) × 費率(TWD/CBM) + 配送附加費。
            材積計算：長(cm) × 寬(cm) × 高(cm) ÷ 1,000,000。
            最低計費為 {rates.constants.MIN_CHARGE_CBM} CBM。
          </p>
        </div>
      </div>
    </div>
  );
}
