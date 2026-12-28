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
  return new Intl.DateTimeFormat("en-US",{timeZone:TZ,hour:"2-digit",minute:"2-digit",...(seconds?{second:"2-digit"}:{}),hour12:true}).format(new Date(iso));
}
export function istLongDate(day:string):string {
  const [y,m,d]=day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN",{timeZone:"UTC",weekday:"long",day:"2-digit",month:"long",year:"numeric"}).format(new Date(Date.UTC(y,m-1,d,12)));
}
function istDayBounds(day:string):{start:number;end:number}{
  const [y,m,d]=day.split("-").map(Number);
  const start=Date.UTC(y,m-1,d)-330*60_000;
  return {start,end:start+24*60*60_000};
}
function clippedDuration(start:number,end:number,day:string):number{
  const b=istDayBounds(day);
  return Math.max(0,Math.min(end,b.end)-Math.max(start,b.start));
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
  const hour=Number(t[1]),minute=Number(t[2]);
  if(hour<1||hour>12||minute>59) throw new Error("Enter a valid 12-hour time between 01:00 and 12:59.");
  let h=hour%12;if(t[3].toUpperCase()==="PM")h+=12;
  const utc=Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]),h,minute)-330*60000;
  return new Date(utc).toISOString();
}
export function isGInAllowed(timestamp: string | Date): boolean {
  const instant = new Date(timestamp).getTime();
  if (!Number.isFinite(instant)) return false;
  const ist = new Date(instant + 330 * 60_000);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return minutes >= 60 && minutes < 23 * 60;
}
export function validateSwipes(input: Swipe[]): string | null {
  const priority:Record<SwipeType,number>={G_IN:0,"3_OUT":1,"3_IN":2,G_OUT:3};
  const sorted=[...input].sort((a,b)=>Date.parse(a.swipe_timestamp)-Date.parse(b.swipe_timestamp)||priority[a.swipe_type]-priority[b.swipe_type]);
  let office=false,floor=false,last=-1,currentDay="";
  for(const s of sorted){
    const ts=Date.parse(s.swipe_timestamp);if(!Number.isFinite(ts))return "Invalid swipe timestamp.";
    const swipeDay=istDate(s.swipe_timestamp);
    // Allow an overnight session to close after midnight. If the first
    // swipe on a later IST date is a fresh G IN, treat the previous day's
    // unclosed session as abandoned and start a new workday.
    if(swipeDay!==currentDay){
      if(currentDay && swipeDay!==currentDay && s.swipe_type==="G_IN"){office=false;floor=false;}
      currentDay=swipeDay;
    }
    if(ts===last){const same=sorted.filter(x=>Date.parse(x.swipe_timestamp)===ts);if(same.length>2||same.filter(x=>x.swipe_type===s.swipe_type).length>1)return "Only a valid entry/exit pair can share the same timestamp.";}last=ts;
    if(s.swipe_type==="G_IN"){if(!isGInAllowed(s.swipe_timestamp))return "G IN is allowed only from 01:00 AM (inclusive) until 11:00 PM (exclusive) India Standard Time.";if(office)return "G IN rejected: already inside the office.";office=true;}
    if(s.swipe_type==="G_OUT"){if(!office)return "G OUT rejected: record G IN first.";if(floor)return "G OUT rejected: record 3 OUT first.";office=false;}
    if(s.swipe_type==="3_IN"){if(!office)return "3 IN rejected: enter the office first.";if(floor)return "3 IN rejected: already on the 3rd floor.";floor=true;}
    if(s.swipe_type==="3_OUT"){if(!floor)return "3 OUT rejected: no active 3 IN session.";floor=false;}
  }
  return null;
}
export type DayTotals={office:number;floor:number;breakMs:number;openOffice:string|null;openFloor:string|null;rows:Swipe[]};
export function calculateDay(input: Swipe[],day: string,now=new Date()): DayTotals {
  const priority:Record<SwipeType,number>={G_IN:0,"3_OUT":1,"3_IN":2,G_OUT:3};
  const all=[...input].sort((a,b)=>Date.parse(a.swipe_timestamp)-Date.parse(b.swipe_timestamp)||priority[a.swipe_type]-priority[b.swipe_type]);
  const rows=all.filter(s=>istDate(s.swipe_timestamp)===day);
  const todayIst=istDate(now),bounds=istDayBounds(day);
  const dayEnd=day===todayIst?Math.min(now.getTime(),bounds.end):bounds.end;
  let officeOpen=false,floorOpen=false,currentDay="";
  let floor=0,openOffice:string|null=null,openFloor:string|null=null;
  for(const s of all){
    const ts=Date.parse(s.swipe_timestamp);
    if(!Number.isFinite(ts)) continue;
    const swipeDay=istDate(s.swipe_timestamp);
    // A fresh G IN on a later IST date starts a new attendance day. If no
    // fresh entry exists, a genuinely open overnight session carries over.
    if(swipeDay!==currentDay){
      if(currentDay && swipeDay!==currentDay && s.swipe_type==="G_IN"){
        officeOpen=false;floorOpen=false;
        openOffice=null;openFloor=null;
      }
      currentDay=swipeDay;
    }
    if(s.swipe_type==="G_IN"){
      if(!officeOpen){officeOpen=true;openOffice=s.swipe_timestamp;}
    } else if(s.swipe_type==="G_OUT"&&officeOpen){
      officeOpen=false;openOffice=null;
    }
    if(s.swipe_type==="3_IN"&&!floorOpen){floorOpen=true;openFloor=s.swipe_timestamp;}
    else if(s.swipe_type==="3_OUT"&&floorOpen){
      floor+=clippedDuration(Date.parse(openFloor!),ts,day);
      floorOpen=false;openFloor=null;
    }
  }
  if(floorOpen&&openFloor) floor+=clippedDuration(Date.parse(openFloor),dayEnd,day);
  // Office time is the complete first-G-IN to final-G-OUT span for each
  // attendance day, including temporary G-OUT -> G-IN gaps. A fresh G IN on
  // the next IST date starts a new day; a genuinely overnight session carries
  // across midnight and is clipped into each calendar day.
  const officeSpans:Array<{start:number;end:number}>=[];
  let spanStart:number|null=null,spanDay:string|null=null,spanEnd:number|null=null,spanOpen=false;
  for(const s of all){
    const ts=Date.parse(s.swipe_timestamp);
    if(!Number.isFinite(ts)) continue;
    const swipeDay=istDate(s.swipe_timestamp);
    if(s.swipe_type==="G_IN"){
      if(spanDay!==null&&swipeDay!==spanDay){
        const end=spanOpen?istDayBounds(spanDay).end:spanEnd;
        if(spanStart!==null&&end!==null) officeSpans.push({start:spanStart,end});
        spanStart=null;spanEnd=null;spanOpen=false;spanDay=null;
      }
      if(spanDay===null){spanDay=swipeDay;spanStart=ts;}
      spanOpen=true;
      spanEnd=null;
    } else if(s.swipe_type==="G_OUT"&&spanOpen){
      spanOpen=false;
      spanEnd=ts;
    }
  }
  if(spanStart!==null&&spanDay!==null){
    const end=spanOpen?now.getTime():spanEnd;
    if(end!==null) officeSpans.push({start:spanStart,end});
  }
  const office=officeSpans.reduce((total,span)=>total+clippedDuration(span.start,span.end,day),0);
  // Break is the non-3rd-floor portion of the full office span. Counting all
  // floor time (not capping it at eight hours) lets extra floor time offset
  // breaks, as required by the attendance policy.
  const breakMs=Math.max(0,office-floor);
  const targetOpen=day===todayIst&&officeOpen;
  return {office,floor,breakMs,openOffice:targetOpen?openOffice:null,openFloor:day===todayIst&&floorOpen?openFloor:null,rows};
}
export function requiredOfficeTime(t:DayTotals):number {
  // Any break allowance over 60 minutes must be made up by extending the
  // first-G-IN to final-G-OUT attendance span. Extra floor time credits break.
  return OFFICE_TARGET+Math.max(0,t.breakMs-60*60_000);
}
/**
 * Office span used only for a live exit projection.
 * Recorded totals remain frozen after G OUT. While today's G OUT may be a
 * temporary outside break, project the first-G-IN-to-now span until the user
 * returns. If both targets were already complete at the last G OUT, freeze
 * the projection too: that was the final logout.
 */
export function projectedOfficeSpan(t: DayTotals,now=new Date()): number {
  if(t.openOffice) return t.office;
  const today=istDate(now);
  const firstIn=t.rows.find(s=>s.swipe_type==="G_IN");
  const lastOut=[...t.rows].reverse().find(s=>s.swipe_type==="G_OUT");
  if(!firstIn||!lastOut||today!==istDate(firstIn.swipe_timestamp)) return t.office;
  const nowMs=now.getTime(),firstMs=Date.parse(firstIn.swipe_timestamp),lastMs=Date.parse(lastOut.swipe_timestamp);
  if(!Number.isFinite(firstMs)||!Number.isFinite(lastMs)||nowMs<lastMs) return t.office;
  const alreadyComplete=t.office>=requiredOfficeTime(t)&&t.floor>=FLOOR_TARGET;
  if(alreadyComplete) return t.office;
  return clippedDuration(firstMs,nowMs,today);
}
export function expectedExit(t: DayTotals,now=new Date()): {time:Date|null;remaining:number;note:string} {
  const officeSpan=projectedOfficeSpan(t,now);
  // Recalculate break against the projected first-entry-to-now span. This
  // matters during a temporary ground-floor exit: the live gap is still
  // consuming the one-hour allowance even before the next G IN is recorded.
  const projectedBreak=Math.max(0,officeSpan-t.floor);
  const projectedOfficeTarget=OFFICE_TARGET+Math.max(0,projectedBreak-60*60_000);
  const officeLeft=Math.max(0,projectedOfficeTarget-officeSpan);
  const floorLeft=Math.max(0,FLOOR_TARGET-t.floor);
  const remaining=Math.max(officeLeft,floorLeft);
  if(remaining===0)return {time:null,remaining:0,note:t.openOffice?"Both targets completed. Record G OUT when you physically leave.":"Both targets completed for this day."};
  const note=t.openFloor?"Estimate assumes you continue on the 3rd floor.":t.openOffice?"Estimate assumes you move to the 3rd floor now.":"Estimate assumes you return to the office and resume 3rd-floor work now.";
  return {time:new Date(now.getTime()+remaining),remaining,note};
}
export function formatDuration(ms:number):string {
  const total=Math.max(0,Math.floor(ms/1000)),h=Math.floor(total/3600),m=Math.floor(total%3600/60),s=total%60;
  return h+"h "+String(m).padStart(2,"0")+"m "+String(s).padStart(2,"0")+"s";
}