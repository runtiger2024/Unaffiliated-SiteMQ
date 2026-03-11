import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import { Calculator, ArrowLeft } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";

export default function Quote() {
  const [, setLocation] = useLocation();
  const [weight, setWeight] = useState("");
  const [length, setLength] = useState("");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [shippingMethod, setShippingMethod] = useState("SEA");
  const [result, setResult] = useState<{ estimatedCost: number; cbm: number; weight: number; method: string } | null>(null);

  const quoteMutation = trpc.public.quote.useMutation({
    onSuccess: (data: any) => {
      setResult({
        estimatedCost: data.estimatedCost,
        cbm: data.cbm,
        weight: data.weight,
        method: data.method,
      });
    },
  });

  const handleCalculate = () => {
    quoteMutation.mutate({
      weight: parseFloat(weight) || 0,
      length: parseFloat(length) || 0,
      width: parseFloat(width) || 0,
      height: parseFloat(height) || 0,
      shippingMethod,
    });
  };

  return (
    <div className="min-h-screen bg-background">
      <nav className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
        <div className="container flex h-16 items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/")}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            返回首頁
          </Button>
          <span className="font-semibold">運費試算</span>
        </div>
      </nav>

      <div className="container py-12 max-w-2xl">
        <div className="text-center mb-8">
          <div className="h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Calculator className="h-7 w-7 text-primary" />
          </div>
          <h1 className="text-3xl font-bold mb-2">運費試算</h1>
          <p className="text-muted-foreground">輸入包裹資訊，即時計算運費</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>包裹資訊</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>重量 (kg)</Label>
                <Input type="number" placeholder="0.0" value={weight} onChange={(e) => setWeight(e.target.value)} />
              </div>
              <div>
                <Label>運送方式</Label>
                <Select value={shippingMethod} onValueChange={setShippingMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SEA">海運</SelectItem>
                    <SelectItem value="AIR">空運</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <Label>長 (cm)</Label>
                <Input type="number" placeholder="0" value={length} onChange={(e) => setLength(e.target.value)} />
              </div>
              <div>
                <Label>寬 (cm)</Label>
                <Input type="number" placeholder="0" value={width} onChange={(e) => setWidth(e.target.value)} />
              </div>
              <div>
                <Label>高 (cm)</Label>
                <Input type="number" placeholder="0" value={height} onChange={(e) => setHeight(e.target.value)} />
              </div>
            </div>
            <Button onClick={handleCalculate} className="w-full" disabled={quoteMutation.isPending}>
              {quoteMutation.isPending ? "計算中..." : "計算運費"}
            </Button>

            {result && (
              <Card className="bg-primary/5 border-primary/20">
                <CardContent className="p-4">
                  <div className="grid grid-cols-3 gap-4 text-center">
                    <div>
                      <p className="text-sm text-muted-foreground">材積 (CBM)</p>
                      <p className="text-lg font-bold">{result.cbm.toFixed(4)}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">計費重量</p>
                      <p className="text-lg font-bold">{result.weight} kg</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">預估運費</p>
                      <p className="text-2xl font-bold text-primary">NT$ {result.estimatedCost}</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground text-center mt-3">
                    運送方式：{result.method === "AIR" ? "空運" : "海運"} | 此為預估金額，實際費用以倉庫秤重為準
                  </p>
                </CardContent>
              </Card>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
