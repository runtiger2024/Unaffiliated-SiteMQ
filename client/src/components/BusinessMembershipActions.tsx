import { UiText } from "@/components/UiText";
import type { MembershipApplication } from '../../../shared/businessMembership';
/** Historical evidence always comes from the application, never today's catalog. */
export function MembershipApplicationNotice({application:a}:{application:MembershipApplication}){
 return <section className="space-y-2 rounded border p-4" aria-label="本次申請條款與告知快照">
  <h3 className="font-bold">本次申請服務條款（{a.snapshot.revision}）</h3><p className="whitespace-pre-wrap leading-7">{a.snapshot.termsText||'歷史條款未留存'}</p>
  {a.consent?<><h3 className="font-bold">本次申請必讀告知（{a.consent.noticeVersion}）</h3><p className="whitespace-pre-wrap text-base leading-7">{a.consent.noticeText}</p><p>{a.consent.acknowledgementText}</p><p>確認時間：{a.consent.acceptedAt}；條款版本：{a.consent.termsVersion}；設定版本：{a.consent.configRevision} / {a.consent.configVersion}</p></>:<p><UiText id="copy.b04652c843b65b7eb6a8" fallback={"歷史申請未留存本版告知同意證據，不以今日告知補記或視為已同意。"} /></p>}
 </section>;
}
