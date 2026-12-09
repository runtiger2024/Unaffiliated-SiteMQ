import { additionalServiceDisplay, additionalServicePriceText, LEGACY_SERVICE_NOTICE, type AdditionalServiceDisplay } from '@shared/additionalServiceDisplay';
export function AdditionalServices({ rows, raw }: { rows?: AdditionalServiceDisplay[]; raw?: unknown }) {
  const services = rows ?? additionalServiceDisplay(raw);
  if (!services.length) return null;
  return <section aria-label="附加服務" className="border rounded-lg p-3 space-y-3"><h4 className="font-medium text-sm">附加服務</h4>{services.map((service, index) => <div key={`${service.id}:${index}`} className="space-y-1 text-sm"><p className="font-medium">{service.name}</p><p>{additionalServicePriceText(service)}</p>{service.description ? <p className="whitespace-pre-wrap text-muted-foreground">{service.description}</p> : null}{service.remark ? <p className="whitespace-pre-wrap rounded border border-amber-200 bg-amber-50 p-2 text-amber-800">服務提示：{service.remark}</p> : null}{service.note ? <p className="whitespace-pre-wrap">客戶備註：{service.note}</p> : null}{service.displaySource === 'legacy_settings' ? <p className="text-xs text-muted-foreground">{LEGACY_SERVICE_NOTICE}</p> : null}</div>)}</section>;
}
