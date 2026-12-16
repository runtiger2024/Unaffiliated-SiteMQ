import { UiText } from "@/components/UiText";
import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Upload, X, Loader2, ImageIcon } from "lucide-react";
import { toast } from "sonner";

interface ImageUploadProps {
  value: string[];
  onChange: (urls: string[]) => void;
  maxFiles?: number;
  label?: string;
  purpose?: "warehouse-icon";
  disabled?: boolean;
  isCurrent?: () => boolean;
  onUpload?: (result: { url: string; iconUploadToken: string }) => void;
  onBusyChange?: (busy: boolean) => void;
}

export function ImageUpload({ value, onChange, maxFiles = 5, label = "上傳照片", purpose, disabled = false, isCurrent = () => true, onUpload, onBusyChange }: ImageUploadProps) {
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled || uploading || !isCurrent()) return;
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if ((!purpose && value.length + files.length > maxFiles) || (purpose && files.length !== 1)) {
      toast.error(`最多只能上傳 ${maxFiles} 張照片`);
      return;
    }

    setUploading(true); onBusyChange?.(true);
    const newUrls: string[] = [];

    for (const file of Array.from(files)) {
      if (purpose && (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024)) {
        toast.error("倉庫圖標僅支援 PNG、JPEG、WebP，最大 2MB"); continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast.error(`${file.name} 超過 10MB 限制`);
        continue;
      }

      const formData = new FormData();
      formData.append("file", file);
      if (purpose) formData.append("purpose", purpose);

      try {
        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
          credentials: "include",
        });
        if (!isCurrent()) break;
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: "上傳失敗" }));
          toast.error(err.error || "上傳失敗");
          continue;
        }
        const data = await res.json();
        if (!isCurrent()) break;
        if (typeof data.url !== "string" || !data.url || (purpose && (typeof data.iconUploadToken !== "string" || !data.iconUploadToken))) { toast.error("圖片上傳結果未確認，請重新選擇圖片"); continue; }
        if (purpose) onUpload?.({ url: data.url, iconUploadToken: data.iconUploadToken });
        newUrls.push(data.url);
      } catch {
        if (isCurrent()) toast.error(`${file.name} 上傳結果未確認，請重新選擇圖片`);
      }
    }

    if (newUrls.length > 0 && isCurrent()) {
      if (!purpose) onChange([...value, ...newUrls]);
      toast.success(`成功上傳 ${newUrls.length} 張照片`);
    }
    setUploading(false); onBusyChange?.(false);
    // Reset input
    if (inputRef.current) inputRef.current.value = "";
  };

  const removeImage = (index: number) => {
    if (disabled || uploading || !isCurrent()) return;
    const next = value.filter((_, i) => i !== index);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <label className="text-sm font-medium">{label}</label>
        <span className="text-xs text-muted-foreground">
          ({value.length}/{maxFiles})
        </span>
      </div>

      {/* Preview Grid */}
      {value.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
          {value.map((url, i) => (
            <div key={i} className="relative group aspect-square rounded-lg overflow-hidden border bg-muted">
              <img src={url} alt={`上傳照片 ${i + 1}`} className="w-full h-full object-cover" />
              <button
                type="button"
                disabled={disabled || uploading}
                aria-label="移除圖片"
                onClick={() => removeImage(i)}
                className="absolute top-1 right-1 p-0.5 rounded-full bg-destructive text-destructive-foreground opacity-100 transition-opacity"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Upload Button */}
      {(purpose || value.length < maxFiles) && (
        <div>
          <input
            ref={inputRef}
            type="file"
            accept={purpose ? "image/png,image/jpeg,image/webp" : "image/*"}
            multiple={!purpose}
            onChange={handleUpload}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
            className="gap-2"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                上傳中...
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                {purpose && value.length ? "更換圖片" : "選擇照片"}
              </>
            )}
          </Button>
          {purpose ? <p className="text-xs text-muted-foreground mt-1">PNG、JPEG、WebP，最大 2MB、4096 邊長及 419 萬像素；上傳後仍需儲存倉庫。</p> : <p className="text-xs text-muted-foreground mt-1"><UiText id="copy.d59df155be3811ca7b3d" fallback={"支援 JPG、PNG、GIF、WebP、HEIC，單檔最大 10MB"} /></p>}
        </div>
      )}
    </div>
  );
}
