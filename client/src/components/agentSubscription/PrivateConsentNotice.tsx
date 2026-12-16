import { UiText } from "@/components/UiText";
import type { PrivateVerificationPolicyNotice } from '@shared/privateVerificationConsent';
export function consentForPolicy(policy: PrivateVerificationPolicyNotice | null | undefined, checked: boolean) {
  if (!policy || policy.state !== 'APPROVED' || !checked) throw new Error('請先閱讀身分文件告知內容並勾選同意');
  return { accepted: true as const, policyVersion: policy.version, noticeDigest: policy.noticeDigest };
}
export function PrivateConsentNotice({ policy, checked, onChange, disabled = false, id }: {
  policy: PrivateVerificationPolicyNotice | null | undefined; checked: boolean;
  onChange: (checked: boolean) => void; disabled?: boolean; id: string;
}) {
  return <section aria-labelledby={`${id}-title`} className="space-y-3 rounded-2xl border border-[#D9E2EC] bg-white p-4 text-sm leading-relaxed">
    <h3 id={`${id}-title`} className="font-bold"><UiText id="copy.7209a7234dec02f962a9" fallback={"身分文件與本人銀行資料告知"} /></h3>
    {!policy ? <p role="status"><UiText id="copy.342874816fc43a28ed3c" fallback={"告知內容待確認，暫時無法收件。"} /></p> : <>
      {policy.state !== 'APPROVED' && <p role="status"><UiText id="copy.8ae781e0fc3a874ad06e" fallback={"以下為尚待確認的告知內容，目前未開放收件。"} /></p>}
      {policy.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      <p className="text-xs">告知版本：{policy.version}</p>
    </>}
    <label htmlFor={`${id}-checkbox`} className="customer-choice flex items-start gap-3">
      <input id={`${id}-checkbox`} type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={checked}
        disabled={disabled || policy?.state !== 'APPROVED'} onChange={event => onChange(event.target.checked)} />
      <span><UiText id="copy.828b75e74268fe9779d5" fallback={"我已閱讀上述蒐集用途、保存期限與權利說明，同意提供本次申請的身分文件與本人銀行證明，交由獲授權人員人工核對。"} /></span>
    </label>
  </section>;
}
