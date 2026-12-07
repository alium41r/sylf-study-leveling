// The pre-paint script. It runs in <head> before the first frame and puts the last compiled theme on the document, so a
// returning visitor never sees the default flash before React mounts. The provider writes the snapshot it reads
// (app/components/aloft/runtime.ts). With no snapshot the server's default stylesheet and the system color scheme decide.
export const ALOFT_STORAGE_KEY = "sylf.aloft.web.v1";
export const ALOFT_SNAPSHOT_KEY = "sylf.aloft.snapshot.v1";

export interface AloftSnapshot {
  version: 1;
  /** The mode preference, so "system" can be resolved against the scheme of the moment the page opens. */
  mode: "system" | "light" | "dark";
  light: SnapshotVariant;
  dark: SnapshotVariant;
}
export interface SnapshotVariant { vars: Record<string, string>; attributes: Record<string, string>; ground: string; polarity: "light" | "dark" }

export const ALOFT_BOOT_SCRIPT = `(function(){try{
var d=document.documentElement;
var dark=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;
var raw=null;try{raw=localStorage.getItem(${JSON.stringify(ALOFT_SNAPSHOT_KEY)});}catch(e){}
var snap=raw?JSON.parse(raw):null;
var mode=snap&&(snap.mode==="light"||snap.mode==="dark")?snap.mode:(dark?"dark":"light");
var v=snap&&snap.version===1?snap[mode]:null;
if(v&&v.vars){
for(var k in v.vars){d.style.setProperty(k,v.vars[k]);}
for(var a in v.attributes){d.setAttribute(a,v.attributes[a]);}
d.style.colorScheme=v.polarity;d.style.backgroundColor=v.ground;
if(v.polarity==="dark"){d.classList.add("dark");}else{d.classList.remove("dark");}
}else{
d.setAttribute("data-mode",mode);d.setAttribute("data-surface-polarity",mode);d.style.colorScheme=mode;
if(mode==="dark"){d.classList.add("dark");}else{d.classList.remove("dark");}
}
}catch(e){}})();`;
