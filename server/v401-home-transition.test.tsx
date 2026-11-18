import { createRWFRequire, RWFSourceHooks } from "./RWF-test-helper";
import React from "react";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { describe, it, expect, vi } from "vitest";

function fixture(native: boolean, options: { mall?: boolean; reduce?: boolean } = {}) {
 const base = native ? "/home/ubuntu/piggy-mobile-full" : "/home/ubuntu/piggy-code-review";
 const path = native ? "src/ui/v399HomeHub.tsx" : "client/src/components/v399HomeHub.tsx";
 const state: any[] = []; let cursor=0; let effects: Array<()=>void>=[]; const cleanups: Array<()=>void>=[];
 let unmounted=false,writes=0; let tree: any; const timers=new Map<number,{fn:()=>void;delay:number}>(); let timerId=0;
 const later=(fn:()=>void,delay:number)=>{timers.set(++timerId,{fn,delay});return timerId;}; const clear=(id:number)=>timers.delete(id);
 let reduceListener: ((v:boolean)=>void)|null=null; const remove=vi.fn(()=>{reduceListener=null;});
 const hooks={...React,startTransition:(action:()=>void)=>action(),useState:(initial:any)=>{const i=cursor++;state[i]??={value:typeof initial==="function"?initial():initial};return [state[i].value,(v:any)=>{if(unmounted){writes++;return;}state[i].value=typeof v==="function"?v(state[i].value):v;}];},useRef:(initial:any)=>{const i=cursor++;state[i]??={current:initial};return state[i];},useEffect:(fn:any,deps:any[])=>{const i=cursor++;if(!state[i]){state[i]={deps};effects.push(()=>{const cleanup=fn();if(cleanup)cleanups.push(cleanup);});}}};
 const module={exports:{} as any}; const brandModule={exports:{} as any};
 const code=(f:string)=>ts.transpileModule(fs.readFileSync(f,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText;
 vm.runInNewContext(code(base+(native?"/src/branding/brandVisuals.ts":"/shared/brandVisuals.ts")),{module:brandModule,exports:brandModule.exports});
 const icons=Object.fromEntries(["Calculator","ClipboardPlus","Package","Truck","ShoppingBag","MessageCircle","Loader2"].map(k=>[k,k]));
 const nativeHost={Image:"Image",Pressable:"Pressable",Text:"Text",View:"View",ActivityIndicator:"ActivityIndicator",StyleSheet:{create:(v:any)=>v},AccessibilityInfo:{isReduceMotionEnabled:async()=>options.reduce===true,addEventListener:(_name:string,fn:(v:boolean)=>void)=>{reduceListener=fn;return {remove};}}};
 const imports:any={react:hooks,"react-dom":{flushSync:(fn:()=>void)=>fn()},"lucide-react":icons,"@shared/brandVisuals":brandModule.exports,"@/src/branding/brandVisuals":brandModule.exports,"react-native":nativeHost,"@expo/vector-icons":{Ionicons:"Ionicons"},"@/lib/trpc":{trpc:{}},"@/lib/homeMemberMetrics":{},"@/lib/homeMetricsRefresh":{}};
 imports["@/components/ui/button"] = { Button: "button" };
 const rwfRequire = createRWFRequire(imports);
 vm.runInNewContext(code(base+"/"+path),{module,exports:module.exports,React,console,setTimeout:later,clearTimeout:clear,window:{setTimeout:later,clearTimeout:clear},fetch:()=>{throw Error("V401_TRANSITION_NETWORK_FORBIDDEN");},require:(id:string)=>{if(Object.hasOwn(imports,id))return imports[id];return rwfRequire(id);}});
 const navigate=vi.fn(),calculate=vi.fn(),mall=vi.fn(),support=vi.fn();const props={mallEnabled:options.mall!==false,onMemberAction:navigate,onCalculate:calculate,onMall:mall,onSupport:support};
 const Component=native?module.exports.HomeServiceGrid:module.exports.HomeServiceHub;
 const render=()=>{cursor=0;tree=Component(props);effects.splice(0).forEach(fn=>fn());};
 const walk=(n:any):any[]=>n==null?[]:Array.isArray(n)?n.flatMap(v=>walk(v)):React.isValidElement(n)?[n,...walk((n as any).props.children)]:[n];
 const nodes=()=>walk(tree);
 const find=(label:string)=>nodes().find(n=>n?.props?.[native?"accessibilityLabel":"aria-label"]===label);
 const flush=async()=>{for(let i=0;i<8;i++){await Promise.resolve();render();}};
 const click=(label:string,event:any={detail:1,button:0})=>{const n=find(label);if(!n)throw Error("NO_BUTTON:"+label);native?n.props.onPress():n.props.onClick(event);render();};
 const tick=()=>{const entry=Array.from(timers)[0];if(!entry)throw Error("NO_TIMER");timers.delete(entry[0]);entry[1].fn();render();};
 const busy=(label:string)=>native?find(label).props.accessibilityState.busy:find(label).props["aria-busy"];
 render();return {nodes,find,flush,render,click,tick,busy,timers,navigate,calculate,mall,support,changeReduce:(v:boolean)=>{reduceListener?.(v);render();},remove,writes:()=>writes,unmount:()=>{unmounted=true;cleanups.forEach(fn=>fn());}};
}

describe("V401 website immediate service transition",()=>{
 it.each([["包裹預報","/dashboard/packages?prealert=1"],["我的包裹","/dashboard/packages"],["我的集運","/dashboard/shipments"]])("%s keeps route and dispatches before timer",(label,route)=>{const h=fixture(false);h.click(label);expect(h.navigate).toHaveBeenCalledTimes(1);expect(h.navigate).toHaveBeenLastCalledWith(route);expect(h.busy(label)).toBe(true);expect(Array.from(h.timers.values())[0].delay).toBe(650);expect(h.nodes().some(n=>n?.type==="Loader2")).toBe(true);h.tick();expect(h.busy(label)).toBe(false);h.unmount();});
 it("calculator callback is immediate and only clicked tile changes",()=>{const h=fixture(false);h.click("運費試算");expect(h.calculate).toHaveBeenCalledOnce();expect(h.navigate).not.toHaveBeenCalled();expect(h.busy("我的包裹")).toBe(false);h.unmount();});
 it("same pointer double-click sends once; after acknowledgement it can retry",()=>{const h=fixture(false);h.click("採購商城");h.click("採購商城");expect(h.mall).toHaveBeenCalledOnce();h.tick();h.click("採購商城");expect(h.mall).toHaveBeenCalledTimes(2);h.unmount();});
 it("keyboard actions are instant without nonessential animation",()=>{const h=fixture(false);h.click("我的包裹",{detail:0,button:0});expect(h.navigate).toHaveBeenCalledOnce();expect(h.busy("我的包裹")).toBe(false);expect(h.timers.size).toBe(0);h.unmount();});
 it("support keeps real new-tab href and modifier click is never intercepted",()=>{const h=fixture(false);const link=h.find("聯絡客服");expect(link.type).toBe("a");expect(link.props.href).toBe("https://lin.ee/Z7Tv87f");expect(link.props.target).toBe("_blank");const prevent=vi.fn();h.click("聯絡客服",{detail:1,button:0,ctrlKey:true,preventDefault:prevent});expect(prevent).not.toHaveBeenCalled();expect(h.timers.size).toBe(0);h.click("聯絡客服",{detail:1,button:0,preventDefault:prevent});expect(h.busy("聯絡客服")).toBe(true);h.click("聯絡客服",{detail:1,button:0,preventDefault:prevent});expect(prevent).toHaveBeenCalledOnce();h.unmount();});
 it("mall off has no fake entry; spinner motion is reduced-motion gated",()=>{const h=fixture(false,{mall:false});expect(h.find("採購商城")).toBeUndefined();h.click("我的包裹");const spinner=h.nodes().find(n=>n?.type==="Loader2");expect(spinner.props.className).toContain("motion-safe:animate-spin");expect(h.find("我的包裹").props.className).toContain("motion-safe:active:scale-[0.97]");h.unmount();});
 it("unmount removes timeout and does not update stale component",()=>{const h=fixture(false);h.click("我的包裹");h.unmount();expect(h.timers.size).toBe(0);expect(h.writes()).toBe(0);});
});
