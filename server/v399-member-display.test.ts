import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as display from "../client/src/lib/notificationDisplay";
import { notificationDestination } from "../client/src/lib/notificationDestination";
import { BRAND_ASSETS, BRAND_PALETTE } from "../shared/brandVisuals";

type Element = { type: string | ((props: any) => unknown); props: any };
function fixture(page: "Dashboard" | "Profile" | "Notifications", input: { summary?: any; summaryError?: boolean; memberNo?: string; notifications?: any[]; lineError?: boolean } = {}) {
  const user = { id: 7, name: "離線會員", memberNo: input.memberNo ?? "RP123456", level: "OLD_DISABLED", openId: "SECRET_OPEN_ID", referralCode: "RP123456", createdAt: "2026-11-01T10:20:30Z" };
  const summary = input.summary ?? { levelState: "assigned", levelName: "歷史尊榮會員", levelCode: "OLD_DISABLED", color: "#2B6490" };
  const rows = input.notifications ?? [{ id: 1, title: "包裹提醒", message: "完整通知第一行\n完整通知第二行", type: "PACKAGE", createdAt: "2026-11-01T10:20:30Z", isRead: false, link: "/dashboard/packages?packageId=1" }];
  const clipboard = vi.fn(async () => undefined);
  const toast = { success: vi.fn(), error: vi.fn() };
  const navigate = vi.fn();
  const invalidate = vi.fn(async () => undefined);
  const mutation = vi.fn(async () => ({ success: true }));
  const summaryQuery = vi.fn(() => ({ data: summary, isLoading: false, isError: input.summaryError ?? false }));
  const currentList = vi.fn(() => ({ data: { data: rows, total: rows.length, unread: 130 }, isLoading: false, isError: false, refetch: vi.fn() }));
  const trpc: any = {
    public: { setting: { useQuery: () => ({ data: { value: JSON.stringify({walletEnabled:false,furnitureEnabled:false}) } }) } },
    memberSummary: { current: { useQuery: summaryQuery } },
    notifications: { list: { useQuery: currentList }, markRead: {useMutation:(opts:any)=>({isPending:false,mutateAsync:async(args:any)=>{ const result = await mutation(args); await opts.onSuccess?.(result); return result; }})},markAllRead:{useMutation:(opts:any)=>({isPending:false,mutate:()=>mutation().then(r=>opts.onSuccess?.(r)).catch(opts.onError)})} },
    wallet:{my:{useQuery:()=>({data:null,isLoading:false})}}, packages:{list:{useQuery:()=>({data:{total:0,data:[]}})},create:{useMutation:()=>({isPending:false})},searchUnclaimed:{useQuery:()=>({data:[],refetch:vi.fn()})},claim:{useMutation:()=>({})}},
    shipments:{list:{useQuery:()=>({data:{total:0,data:[]}})}},
    warehouses:{list:{useQuery:()=>({data:[],isLoading:false,isError:false,refetch:vi.fn()})}},
    auth:{updateEmailDirect:{useMutation:()=>({})},updateProfile:{useMutation:()=>({})},changePassword:{useMutation:()=>({})}},
    line:{getStatus:{useQuery:()=>({data:{linked:false},isLoading:false,isError:input.lineError??false,refetch:vi.fn()})},getLoginUrl:{useQuery:()=>({data:{configured:false}})},unlinkAccount:{useMutation:()=>({})},linkAccount:{useMutation:()=>({})}},
    useUtils:()=>({notifications:{list:{invalidate},badgeCounts:{invalidate},unreadCount:{invalidate}},auth:{me:{invalidate}},packages:{list:{invalidate}}}),
  };
  const frames = new Map<string, any[]>(); let slots:any[]; let cursor=0;
  const react={useState:(initial:any)=>{const i=cursor++;if(!(i in slots))slots[i]=typeof initial==="function"?initial():initial;const own=slots;return [slots[i],(value:any)=>{own[i]=typeof value==="function"?value(own[i]):value;}];},useEffect:()=>{},useRef:(initial:any)=>{const i=cursor++;if(!(i in slots))slots[i]={current:initial};return slots[i];}};
  const jsx=(type:Element["type"],props:any)=>({type,props});
  const componentNames=["Card","CardContent","CardHeader","CardTitle","CardDescription","Button","Input","Label","Dialog","DialogContent","DialogHeader","DialogTitle","DialogFooter","DialogClose","Switch","Tabs","TabsContent","TabsList","TabsTrigger","Separator"];
  const imports:Record<string,any>={
    react,"react/jsx-runtime":{jsx,jsxs:jsx,Fragment:"Fragment"},
    "@/contexts/LanguageContext":{useLanguage:()=>({t:(text:string)=>text})},"@/components/UserDashboardLayout":{default:({children}:any)=>jsx("Layout",{children})},
    "@/_core/hooks/useAuth":{useAuth:()=>({user,logout:vi.fn()})},"@/lib/trpc":{trpc},wouter:{useLocation:()=>["/dashboard",navigate]},sonner:{toast},
    "@/lib/format":{formatDate:()=>"unused",formatDateShort:()=>"unused",formatCurrency:()=>"unused"},"@shared/brandVisuals":{BRAND_ASSETS,BRAND_PALETTE},
    "@/components/ImageUpload":{ImageUpload:"ImageUpload"},"@/components/StatusBadge":{PaginationBar:"PaginationBar"},"@/lib/notificationDestination":{notificationDestination},"@/lib/notificationDisplay":display,
    "@/components/BatchPrealertForm":{BatchPrealertForm:"BatchPrealertForm",PrealertWarehouseField:"PrealertWarehouseField",usePrealertWarehouses:(enabled:boolean)=>{trpc.warehouses.list.useQuery(undefined,{enabled});return {warehouses:[],selected:null,loading:false,error:false,select:vi.fn(),refetch:vi.fn()};}},"@/components/PrealertSteps":{PrealertSteps:"PrealertSteps"},"@/components/MeasurementGuide":{MeasurementGuide:"MeasurementGuide"},"@/components/WarehousePicker":{WarehousePicker:"WarehousePicker"},
  };
  for(const path of ["card","button","input","label","dialog","switch","tabs","separator"]) imports[`@/components/ui/${path}`]=Object.fromEntries(componentNames.map(name=>[name,name]));
  imports["lucide-react"]=Object.fromEntries(["Package","Truck","Wallet","Bell","ArrowRight","Loader2","Sofa","Search","BoxIcon","Upload","User","ChevronRight","FileText","Plus","Trash2","CheckCircle2","Crown","TrendingUp","Copy","Link2","Unlink","MessageCircle","Shield","MapPin","Mail","ShieldCheck","AlertCircle","Send","Lock","Eye","EyeOff","Save","CheckCheck","ShoppingBag","Receipt","ChevronDown"].map(name=>[name,name]));
  const module={exports:{} as any};const code=ts.transpileModule(readFileSync(`/home/ubuntu/piggy-code-review/client/src/pages/dashboard/${page}.tsx`,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  runInNewContext(code,{module,exports:module.exports,require:(id:string)=>{if(Object.hasOwn(imports,id))return imports[id];throw new Error(`V399_MEMBER_UNEXPECTED_IMPORT:${id}`);},window:{location:{origin:"https://offline.example.invalid",search:"",pathname:"/dashboard/profile"}},navigator:{clipboard:{writeText:clipboard}},URLSearchParams,URL,console});
  function call(fn:any,props:any,key:string){const prev=slots;const prevCursor=cursor;slots=frames.get(key)??[];frames.set(key,slots);cursor=0;try{return fn(props);}finally{slots=prev;cursor=prevCursor;}}
  const render=()=>{const nodes:Element[]=[];function walk(node:any,key:string){if(!node||typeof node!=="object")return;if(Array.isArray(node)){node.forEach((n,i)=>walk(n,`${key}/${i}`));return;}if(typeof node.type==="function"){walk(call(node.type,node.props,key),`${key}/component`);return;}nodes.push(node);if(node.type==="Dialog"&&!node.props.open)return;walk(node.props.children,`${key}/children`);}walk(call(module.exports.default,{},"root"),"tree");return nodes;};
  const directText=(child:any):string=>Array.isArray(child)?child.map(directText).join(" "):typeof child==="string"||typeof child==="number"?String(child):"";
  const text=(nodes=render())=>nodes.map(n=>directText(n.props.children)).join(" ");
  const button=(label:string)=>{const n=render().find(n=>n.type==="Button"&&(n.props["aria-label"]===label||directText(n.props.children).trim()===label));if(!n)throw new Error(`V399_MEMBER_MISSING_BUTTON:${label}`);return n;};
  return {user,render,text,button,clipboard,toast,navigate,invalidate,mutation,summaryQuery,currentList};
}
const deferred=<T,>()=>{let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};};

describe("V399 member notification pure display",()=>{
  it.each([["PACKAGE","包裹"],["SHIPMENT","集運"],["MALL_ORDER","商城"],["INVOICE","發票"],["MALL_INVOICE","發票"],["PAYMENT","其他"],["UNKNOWN","其他"],[null,"其他"],["__proto__","其他"]])("%s uses display label only",(type,label)=>{expect(display.notificationDisplay(type).label).toBe(label);});
  it.each([null,undefined,"","not-date","2026-02-30T01:02:03Z","2026-13-01T01:02:03Z","2026-11-01T24:00:00Z",new Date(NaN),NaN])("invalid date %s is unknown",value=>{expect(display.notificationDateLabel(value)).toBe("時間未知");});
  it("formats actual time with Taiwan timezone, no Date.now fallback",()=>{expect(display.notificationDateLabel("2026-11-01T10:20:30Z")).toBe("2026/11/01 18:20:30");expect(display.notificationDateLabel("2026-11-01 18:20:30")).toBe("2026/11/01 18:20:30");});
  it.each(["PACKAGE","SHIPMENT","PAYMENT","INVOICE","UNKNOWN"])("%s is never collapsed even if read",type=>{expect(display.isSecondaryNotification({type,isRead:true})).toBe(false);});
  it("read service can collapse, unread never",()=>{expect(display.isSecondaryNotification({type:"SYSTEM",isRead:true})).toBe(true);expect(display.isSecondaryNotification({type:"SYSTEM",isRead:false})).toBe(false);});
});

describe("V399 member web real pages offline",()=>{
  it.each(["Dashboard","Profile"] as const)("%s displays true historical assigned level from current, not public list",page=>{const h=fixture(page);expect(h.text()).toContain("歷史尊榮會員");expect(h.summaryQuery).toHaveBeenCalledWith(undefined,{enabled:true});expect(h.render().some(n=>n.type==="img"&&n.props.src===BRAND_ASSETS.logo)).toBe(true);});
  it.each(["Dashboard","Profile"] as const)("%s unknown/error displays pending, not fake downgrade",page=>{const h=fixture(page,{summary:{levelState:"unknown",levelName:null}});expect(h.text()).toContain("會員等級待更新");expect(h.text()).not.toContain("一般會員");const fail=fixture(page,{summaryError:true});expect(fail.text()).toContain("會員等級待更新");});
  it("missing Dashboard RP never exposes partial openID",()=>{const h=fixture("Dashboard",{memberNo:""});expect(h.text()).toContain("會員編號待更新");expect(h.text()).not.toContain("SECRET");});
  it.each(["Dashboard","Profile"] as const)("%s waits clipboard before success and reports failure",async page=>{const h=fixture(page);const pending=deferred<void>();h.clipboard.mockReturnValueOnce(pending.promise);const action=h.button("複製會員編號").props.onClick();await Promise.resolve();expect(h.toast.success).not.toHaveBeenCalled();expect(h.clipboard).toHaveBeenCalledWith("RP123456");pending.resolve();await action;expect(h.toast.success).toHaveBeenCalledWith("會員編號已複製");h.toast.success.mockClear();h.clipboard.mockRejectedValueOnce(new Error("offline"));await h.button("複製會員編號").props.onClick();expect(h.toast.error).toHaveBeenCalled();expect(h.toast.success).not.toHaveBeenCalled();});
  it("Profile LINE failure is truthful customer copy, no backend instructions",()=>{const h=fixture("Profile",{lineError:true});expect(h.text()).toContain("暫時無法確認 LINE 綁定狀態");expect(h.text()).not.toContain("Channel Secret");});
  it("notification has type label, real date, full body, red dot and complete unread summary",()=>{const h=fixture("Notifications");expect(h.text()).toContain("包裹");expect(h.text()).toContain("完整通知第二行");expect(h.text()).toContain("2026/11/01 18:20:30");expect(h.text()).toContain("您有 130 則未讀通知");expect(h.render().some(n=>n.props.className?.includes("bg-red-500"))).toBe(true);expect(h.render().find(n=>n.type==="Card"&&n.props.role==="button")?.props.tabIndex).toBe(0);});
  it("read success then cache invalidate then safe navigation remains in order",async()=>{const h=fixture("Notifications");const marked=deferred<{success:true}>();const refreshed=deferred<void>();h.mutation.mockReturnValueOnce(marked.promise);h.invalidate.mockReturnValueOnce(refreshed.promise);const click=h.render().find(n=>n.type==="Card"&&n.props.role==="button")!.props.onClick();await Promise.resolve();expect(h.navigate).not.toHaveBeenCalled();marked.resolve({success:true});await Promise.resolve();await Promise.resolve();expect(h.navigate).not.toHaveBeenCalled();refreshed.resolve();await click;expect(h.navigate).toHaveBeenCalledWith("/dashboard/packages?packageId=1");expect(h.invalidate).toHaveBeenCalledTimes(3);});
  it("read failure and unsafe destination never navigate",async()=>{const h=fixture("Notifications");h.mutation.mockRejectedValueOnce(new Error("offline"));await h.render().find(n=>n.props.role==="button")!.props.onClick();expect(h.navigate).not.toHaveBeenCalled();expect(h.text()).toContain("無法更新通知狀態");const bad=fixture("Notifications",{notifications:[{id:1,title:"未知通知",message:"完整",type:"UNKNOWN",createdAt:"bad-date",isRead:true,link:"https://evil.invalid/private"}]});await bad.render().find(n=>n.props.role==="button")!.props.onClick();expect(bad.navigate).not.toHaveBeenCalled();expect(bad.text()).toContain("時間未知");});
  it("read service accordion preserves original ordering on expansion",()=>{const h=fixture("Notifications",{notifications:[{id:1,title:"次要通知",type:"SYSTEM",isRead:true},{id:2,title:"重要通知",type:"PAYMENT",isRead:false}]});expect(h.text()).not.toContain("次要通知");h.button("展開已讀服務通知").props.onClick();expect(h.text()).toContain("次要通知");});
});
