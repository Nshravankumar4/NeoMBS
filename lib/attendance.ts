export type SwipeType = "G_IN" | "G_OUT" | "3_IN" | "3_OUT";
export type Swipe = { id: string; user_id?: string; swipe_type: SwipeType; swipe_timestamp: string; swipe_source: "AUTOMATIC" | "MANUAL" };
export const OFFICE_TARGET = 9 * 60 * 60 * 1000;
export const FLOOR_TARGET = 8 * 60 * 60 * 1000;
export const TZ = "Asia/Kolkata";
export const swipeLabel: Record<SwipeType,string> = { G_IN:"G IN", G_OUT:"G OUT", "3_IN":"3 IN", "3_OUT":"3 OUT" };
export const swipeLocation: Record<SwipeType,string> = { G_IN:"Ground floor", G_OUT:"Ground floor", "3_IN":"3rd floor", "3_OUT":"3rd floor" };
export function istDate(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(iso));
}
export function istTime(iso: string | Date, seconds=false): string {
  return new Intl.DateTimeFormat("en-IN",{timeZone:TZ,hour:"2-digit",minute:"2-digit",...(seconds?{second:"2-digit"}:{}),hour12:true}).format(new Date(iso));
}
export function istDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN",{timeZone:TZ,dateStyle:"medium",timeStyle:"short",hour12:true}).format(new Date(iso));
}
export function localDateTimeToIso(date: string,time: string): string {
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t=/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time.trim());
  if(!m || !t) throw new Error("Enter a valid date and time, e.g. 01:30 PM.");
  const y=Number(m[1]),mo=Number(m[2]),day=Number(m[3]),check=new Date(Date.UTC(y,mo-1,day));
  if(check.getUTCFullYear()!==y||check.getUTCMonth()!==mo-1||check.getUTCDate()!==day) throw new Error("Enter a real calendar date.");
  let h=Number(t[1])%12;if(t[3].toUpperCase()==="PM")h+=12;
  const utc=Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]),h,Number(t[2]))-330*60000;
  return new Date(utc).toISOString();
}
export function validateSwipes(input: Swipe[]): string | null {
  const sorted=[...input].sort((a,b)=>Date.parse(a.swipe_timestamp)-Date.parse(b.swipe_timestamp));
  let day="",office=false,floor=false,last=-1;
  for(const s of sorted){
    const ts=Date.parse(s.swipe_timestamp);if(!Number.isFinite(ts))return "Invalid swipe timestamp.";
    const d=istDate(s.swipe_timestamp);if(d!==day){if(day&&(office||floor))return "A swipe session is still open at the India date boundary. Close all sessions before midnight.";day=d;office=false;floor=false;last=-1;}
    if(ts===last)return "Two swipes cannot have the same timestamp.";last=ts;
    if(s.swipe_type==="G_IN"){if(office)return "G IN rejected: already inside the office.";office=true;}
    if(s.swipe_type==="G_OUT"){if(!office)return "G OUT rejected: record G IN first.";if(floor)return "G OUT rejected: record 3 OUT first.";office=false;}
    if(s.swipe_type==="3_IN"){if(!office)return "3 IN rejected: enter the office first.";if(floor)return "3 IN rejected: already on the 3rd floor.";floor=true;}
    if(s.swipe_type==="3_OUT"){if(!floor)return "3 OUT rejected: no active 3 IN session.";floor=false;}
  }
  return null;
}
export type DayTotals={office:number;floor:number;breakMs:number;openOffice:string|null;openFloor:string|null;rows:Swipe[]};
export function calculateDay(input: Swipe[],day: string,now=new Date()): DayTotals {
  const rows=input.filter(s=>istDate(s.swipe_timestamp)===day).sort((a,b)=>Date.parse(a.swipe_timestamp)-Date.parse(b.swipe_timestamp));
  let office=0,floor=0,openOffice:string|null=null,openFloor:string|null=null;
  for(const s of rows){const t=Date.parse(s.swipe_timestamp);
    if(s.swipe_type==="G_IN")openOffice=s.swipe_timestamp;
    if(s.swipe_type==="G_OUT"&&openOffice){office+=Math.max(0,t-Date.parse(openOffice));openOffice=null;}
    if(s.swipe_type==="3_IN")openFloor=s.swipe_timestamp;
    if(s.swipe_type==="3_OUT"&&openFloor){floor+=Math.max(0,t-Date.parse(openFloor));openFloor=null;}
  }
  if(day===istDate(now)){if(openOffice)office+=Math.max(0,now.getTime()-Date.parse(openOffice));if(openFloor)floor+=Math.max(0,now.getTime()-Date.parse(openFloor));}
  return {office,floor,breakMs:Math.max(0,office-floor),openOffice,openFloor,rows};
}
export function expectedExit(t: DayTotals,now=new Date()): {time:Date|null;remaining:number;note:string} {
  const officeLeft=Math.max(0,OFFICE_TARGET-t.office),floorLeft=Math.max(0,FLOOR_TARGET-t.floor),remaining=Math.max(officeLeft,floorLeft);
  if(remaining===0)return {time:now,remaining:0,note:"Both targets completed. You can log out now."};
  const note=t.openFloor?"Estimate assumes you continue on the 3rd floor.":t.openOffice?"Estimate assumes you move to the 3rd floor now.":"Estimate assumes you enter the office and start on the 3rd floor now.";
  return {time:new Date(now.getTime()+remaining),remaining,note};
}
export function formatDuration(ms:number):string {
  const total=Math.max(0,Math.floor(ms/1000)),h=Math.floor(total/3600),m=Math.floor(total%3600/60),s=total%60;
  return h+"h "+String(m).padStart(2,"0")+"m "+String(s).padStart(2,"0")+"s";
}