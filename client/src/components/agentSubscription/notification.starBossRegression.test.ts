import { describe, expect, it } from 'vitest';
import { starBossNotificationText } from '@/lib/starBossPresentation';
import { notificationDisplay } from '@/lib/notificationDisplay';
describe('known business notification read-only mapping',()=>{
 it('renames known subscription notification but keeps historical DTO byte-for-byte',()=>{const row={type:'agent_subscription_admin',title:'代理年費申請',message:'代理銀行費用憑證待審',link:'/admin/agent-subscriptions?purchaseId=41'};const before=JSON.stringify(row);expect(starBossNotificationText(row.title,row)).toBe('星星老闆年費申請');expect(starBossNotificationText(row.message,row)).toBe('星星老闆銀行費用憑證待審');expect(JSON.stringify(row)).toBe(before);});
 it('known agent path maps only render text, unknown notification types keep original key/category',()=>{expect(starBossNotificationText('代理積分',{type:'OTHER',link:'/dashboard/agent-rewards'})).toBe('星星老闆積分');const row={type:'UNKNOWN_ORIGINAL_KEY',link:'/not-an-agent'};expect(starBossNotificationText('授權代理與網路代理伺服器',row)).toBe('授權代理與網路代理伺服器');expect(row.type).toBe('UNKNOWN_ORIGINAL_KEY');expect(notificationDisplay(row.type).category).toBe('other');});
});
