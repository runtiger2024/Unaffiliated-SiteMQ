export type MatrixCell = '未授予'|'具入口資格／仍須條件核驗'|'目前未開放'|'尚未核實';
export const permissionMatrixActions = [
 {id:'find',label:'查件',any:['warehouse_find','warehouse_scan','packages'],legacy:true,extraConditions:'查件不代表入庫或歸戶',availability:'existing'},
 {id:'scan',label:'一般入庫',any:['warehouse_scan','packages'],legacy:true,extraConditions:'同倉、狀態、來源、鎖內重查；商城另有履約授權',availability:'existing'},
 {id:'claim_assign',label:'無主件歸戶／認領審核',any:['super_admin'],legacy:true,extraConditions:'完整管理員；原因／requestId／revision；原倉、來源、集運守衛',availability:'existing'},
 {id:'warehouse_handoff',label:'例外責任交接',any:['warehouses'],legacy:true,extraConditions:'既有 warehouses／完整管理員；承接者需同等資格，交接不移件',availability:'existing'},
 {id:'users',label:'會員管理',any:['users'],legacy:true,extraConditions:'非純唯讀；合併另有本人及管理帳號限制',availability:'existing'},
 {id:'transfer',label:'物流核款入口',any:['transfers'],legacy:true,extraConditions:'真交易鎖及款額／來源驗證；不附帶倉務權',availability:'existing'},
 {id:'payments',label:'一般付款管理',any:[],legacy:true,extraConditions:'職務路徑未映射；不能因 payments grant 宣稱可核款',availability:'existing'},
 {id:'mall_payment',label:'商城核款入口',any:['mall_orders'],legacy:true,extraConditions:'款額、狀態、附加費及交易鎖',availability:'existing'},
 {id:'invoice',label:'商城開票',any:['invoices'],legacy:false,extraConditions:'invoices／super_admin 獨立 grant；票面與核款再驗',availability:'existing'},
 {id:'mall_fulfillment',label:'商城履約',any:['mall_orders'],legacy:false,extraConditions:'另外須階段 warehouse_scan／shipments、warehouse_scope、啟用帳號與持久化授權',availability:'existing'},
 {id:'cost',label:'私有成本',any:['mall_costs'],legacy:false,extraConditions:'不繼承一般 admin 通行；不回成本值',availability:'existing'},
 {id:'disabled',label:'退款、錢包／點數／優惠券／刷卡／虛擬帳號',any:[],legacy:false,extraConditions:'目前未開放',availability:'closed'},
] as const;
export function matrixCell(grants:readonly string[],enabled:boolean,action:typeof permissionMatrixActions[number],legacy=false):MatrixCell {
 if(action.availability==='closed')return '目前未開放';
 return enabled&&(grants.includes('super_admin')||(action.legacy&&legacy)||action.any.some(p=>grants.includes(p)))?'具入口資格／仍須條件核驗':'未授予';
}
