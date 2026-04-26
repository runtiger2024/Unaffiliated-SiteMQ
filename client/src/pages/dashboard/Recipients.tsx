import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Users, Plus, Loader2, Trash2, Edit, Star, MapPin } from "lucide-react";
import { RemoteAreaBadge } from "@/components/RemoteAreaBadge";
import { useState, useRef } from "react";
import { toast } from "sonner";

export default function Recipients() {
  return <UserDashboardLayout><RecipientsContent /></UserDashboardLayout>;
}

function RecipientsContent() {
  const { t } = useLanguage();
  const [showCreate, setShowCreate] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.recipients.list.useQuery();

  const createMutation = trpc.recipients.create.useMutation({
    onSuccess: () => { toast.success("收件人已新增"); setShowCreate(false); utils.recipients.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const updateMutation = trpc.recipients.update.useMutation({
    onSuccess: () => { toast.success("收件人已更新"); setEditItem(null); utils.recipients.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const deleteMutation = trpc.recipients.delete.useMutation({
    onSuccess: () => { toast.success("收件人已刪除"); utils.recipients.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    createMutation.mutate({
      name: fd.get("name") as string,
      phone: fd.get("phone") as string,
      address: fd.get("address") as string,
      idNumber: fd.get("idNumber") as string,
      taxId: (fd.get("taxId") as string) || undefined,
      invoiceTitle: (fd.get("invoiceTitle") as string) || undefined,
      isDefault: fd.get("isDefault") === "on",
    });
  };

  const handleUpdate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    updateMutation.mutate({
      id: editItem.id,
      name: (fd.get("name") as string) || undefined,
      phone: (fd.get("phone") as string) || undefined,
      address: (fd.get("address") as string) || undefined,
      idNumber: (fd.get("idNumber") as string) || undefined,
      taxId: (fd.get("taxId") as string) || undefined,
      invoiceTitle: (fd.get("invoiceTitle") as string) || undefined,
      isDefault: fd.get("isDefault") === "on",
    });
  };

  const items = (data) ?? [];

  const RecipientForm = ({ onSubmit, defaults, isPending, submitLabel }: any) => {
    const [addrRemoteResult, setAddrRemoteResult] = useState<any>(null);
    const [addrDetecting, setAddrDetecting] = useState(false);
    const addrDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const detectMut = trpc.calculator.detectRemoteArea.useMutation();

    return (
      <form onSubmit={onSubmit} className="space-y-4">
        <div><Label>姓名 *</Label><Input name="name" required defaultValue={defaults?.name} /></div>
        <div><Label>電話 *</Label><Input name="phone" required defaultValue={defaults?.phone} /></div>
        <div>
          <Label className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5" />
            地址 * <span className="text-xs text-muted-foreground font-normal">（自動判別偏遠地區）</span>
          </Label>
          <div className="relative mt-1">
            <Textarea
              name="address"
              required
              defaultValue={defaults?.address}
              placeholder="請輸入完整地址，例如：花蓮縣壽豐鄉..."
              onChange={(e) => {
                const addr = e.target.value;
                if (addrDebounceRef.current) clearTimeout(addrDebounceRef.current);
                if (addr.length < 2) { setAddrRemoteResult(null); return; }
                addrDebounceRef.current = setTimeout(async () => {
                  setAddrDetecting(true);
                  try {
                    const result = await detectMut.mutateAsync({ address: addr });
                    setAddrRemoteResult(result);
                  } catch { setAddrRemoteResult(null); }
                  finally { setAddrDetecting(false); }
                }, 600);
              }}
            />
            {addrDetecting && <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin text-muted-foreground" />}
          </div>
          {addrRemoteResult && addrRemoteResult.matchMethod !== "none" && (
            <div className="mt-2">
              <RemoteAreaBadge
                isRemote={addrRemoteResult.isRemote}
                level={addrRemoteResult.level}
                label={addrRemoteResult.label}
                fee={addrRemoteResult.fee}
                matchedCity={addrRemoteResult.matchedCity}
                matchedDistrict={addrRemoteResult.matchedDistrict}
                confidence={addrRemoteResult.confidence}
                compact
              />
            </div>
          )}
        </div>
        <div><Label>身分證字號 *</Label><Input name="idNumber" required defaultValue={defaults?.idNumber} /></div>
        <div className="grid grid-cols-2 gap-4">
          <div><Label>統一編號</Label><Input name="taxId" defaultValue={defaults?.taxId} /></div>
          <div><Label>發票抬頭</Label><Input name="invoiceTitle" defaultValue={defaults?.invoiceTitle} /></div>
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" name="isDefault" defaultChecked={defaults?.isDefault} className="rounded" />
          <span className="text-sm">設為預設收件人</span>
        </label>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">{t("取消")}</Button></DialogClose>
          <Button type="submit" disabled={isPending}>
            {isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}{submitLabel}
          </Button>
        </DialogFooter>
      </form>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">收件人管理</h1>
          <p className="text-muted-foreground">管理您的常用收件人資訊</p>
        </div>
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" />新增收件人</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>新增收件人</DialogTitle></DialogHeader>
            <RecipientForm onSubmit={handleCreate} isPending={createMutation.isPending} submitLabel="新增" />
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {items.map((r: any) => (
            <Card key={r.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium">{r.name}</span>
                      {r.isDefault && <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />}
                    </div>
                    <p className="text-sm text-muted-foreground">{r.phone}</p>
                    <p className="text-sm text-muted-foreground mt-1">{r.address}</p>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditItem(r)}><Edit className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => {
                      if (confirm("確定要刪除此收件人？")) deleteMutation.mutate({ id: r.id });
                    }}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="text-center py-20">
          <Users className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">暫無收件人</p>
          <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4 mr-1" />新增第一個收件人</Button>
        </div>
      )}

      <Dialog open={!!editItem} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>編輯收件人</DialogTitle></DialogHeader>
          {editItem && <RecipientForm onSubmit={handleUpdate} defaults={editItem} isPending={updateMutation.isPending} submitLabel="更新" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
