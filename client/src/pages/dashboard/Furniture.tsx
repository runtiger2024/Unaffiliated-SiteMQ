import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Sofa, Plus, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  PENDING: { label: "待處理", color: "bg-yellow-100 text-yellow-700" },
  QUOTED: { label: "已報價", color: "bg-blue-100 text-blue-700" },
  CONFIRMED: { label: "已確認", color: "bg-indigo-100 text-indigo-700" },
  PURCHASED: { label: "已採購", color: "bg-purple-100 text-purple-700" },
  SHIPPED: { label: "已出貨", color: "bg-teal-100 text-teal-700" },
  COMPLETED: { label: "已完成", color: "bg-green-100 text-green-700" },
  CANCELLED: { label: "已取消", color: "bg-gray-100 text-gray-700" },
};

export default function Furniture() {
  return <UserDashboardLayout><FurnitureContent /></UserDashboardLayout>;
}

function FurnitureContent() {
  const [showCreate, setShowCreate] = useState(false);
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.furniture.list.useQuery();

  const createMutation = trpc.furniture.create.useMutation({
    onSuccess: () => { toast.success("代購需求已提交"); setShowCreate(false); utils.furniture.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    createMutation.mutate({
      productName: fd.get("productName") as string,
      productUrl: (fd.get("productUrl") as string) || undefined,
      quantity: parseInt(fd.get("quantity") as string) || 1,
      budget: (fd.get("budget") as string) || undefined,
      description: (fd.get("description") as string) || undefined,
      contactInfo: (fd.get("contactInfo") as string) || undefined,
    });
  };

  const items = (data as any[]) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">傢俱代購</h1>
          <p className="text-muted-foreground">提交您的傢俱代購需求</p>
        </div>
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" />新增需求</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>新增傢俱代購需求</DialogTitle></DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4">
              <div><Label>商品名稱 *</Label><Input name="productName" required /></div>
              <div><Label>商品連結</Label><Input name="productUrl" placeholder="https://..." /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><Label>數量</Label><Input name="quantity" type="number" defaultValue="1" min="1" /></div>
                <div><Label>預算</Label><Input name="budget" placeholder="NT$ ..." /></div>
              </div>
              <div><Label>需求描述</Label><Textarea name="description" placeholder="請描述您的需求，如尺寸、顏色等" /></div>
              <div><Label>聯絡方式</Label><Input name="contactInfo" placeholder="LINE ID 或電話" /></div>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}提交
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((item: any) => (
            <Card key={item.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <Sofa className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">{item.productName}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[item.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                        {STATUS_MAP[item.status]?.label ?? item.status}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      數量：{item.quantity}{item.budget ? ` | 預算：${item.budget}` : ""}
                    </p>
                    {item.description && <p className="text-sm text-muted-foreground mt-1">{item.description}</p>}
                    {item.quotedPrice && <p className="text-sm font-medium text-primary mt-1">報價：NT$ {item.quotedPrice}</p>}
                    {item.adminNote && <p className="text-xs text-muted-foreground mt-1">管理員備註：{item.adminNote}</p>}
                    <p className="text-xs text-muted-foreground mt-1">{new Date(item.createdAt).toLocaleDateString("zh-TW")}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="text-center py-20">
          <Sofa className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">暫無代購需求</p>
          <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4 mr-1" />提交第一個需求</Button>
        </div>
      )}
    </div>
  );
}
