import { useEffect, useRef, useState } from "react";
import { warehouseTrpc } from "./trpc";
import { Button } from "@/components/ui/button";
export function PrivateWarehousePhoto({
  shipmentId,
  photoRef,
  staff = false,
  label = "作業照片",
}: {
  shipmentId: number;
  photoRef: string;
  staff?: boolean;
  label?: string;
}) {
  const utils = warehouseTrpc.useUtils();
  const identity = `${shipmentId}:${staff ? "staff" : "member"}:${photoRef}`;
  const [image, setImage] = useState<{ identity: string; uri: string } | null>(
    null,
  );
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const live = useRef(true),
    generation = useRef(0),
    inFlight = useRef(false);
  useEffect(() => {
    live.current = true;
    generation.current++;
    inFlight.current = false;
    setImage(null);
    setMessage("");
    setBusy(false);
    return () => {
      live.current = false;
      generation.current++;
      inFlight.current = false;
    };
  }, [shipmentId, photoRef, staff]);
  async function load() {
    if (inFlight.current || !live.current) return;
    inFlight.current = true;
    const requestGeneration = generation.current;
    const current = () =>
      live.current && generation.current === requestGeneration;
    setBusy(true);
    setImage(null);
    setMessage("");
    try {
      const input = { shipmentId, ref: photoRef };
      const value = staff
        ? await utils.client.warehouseOperations.adminGetPhoto.query(input)
        : await utils.client.warehouseOperations.getMyPhoto.query(input);
      if (!current()) return;
      if (
        value.ref !== photoRef ||
        value.cacheControl !== "no-store" ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(value.base64)
      )
        throw new Error("照片來源未確認");
      const magic = atob(value.base64).slice(0, 12);
      const mime = magic.startsWith("\xff\xd8\xff")
        ? "image/jpeg"
        : magic.startsWith("\x89PNG")
          ? "image/png"
          : magic.startsWith("RIFF") && magic.slice(8) === "WEBP"
            ? "image/webp"
            : null;
      if (!mime) throw new Error("照片格式未知");
      setImage({ identity, uri: `data:${mime};base64,${value.base64}` });
      setMessage("僅暫存此視窗，關閉即清除。");
    } catch (e) {
      if (current())
        setMessage(e instanceof Error ? e.message : "私有照片待確認");
    } finally {
      if (current()) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }
  const visible = image?.identity === identity ? image.uri : null;
  return (
    <div className="space-y-2">
      <Button
        className="h-auto min-h-11 max-w-full whitespace-normal"
        variant="outline"
        disabled={busy}
        onClick={() => void load()}
      >
        授權讀取{label}
      </Button>
      {visible && (
        <>
          <Button
            className="h-auto min-h-11 max-w-full whitespace-normal"
            variant="outline"
            onClick={() => {
              setImage(null);
              setMessage("照片已從此視窗清除。");
            }}
          >
            關閉並清除照片
          </Button>
          <img
            alt="授權倉庫作業照片"
            src={visible}
            className="max-h-80 max-w-full object-contain"
          />
        </>
      )}
      <p role="status">{message}</p>
    </div>
  );
}
