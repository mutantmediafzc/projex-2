import Image from "next/image";

/** Pages clients or the public open: they never get Cream's own loading screen. */
const NO_SPLASH = ["/roca", "/strategy", "/reports", "/elitestory", "/public", "/project-completion", "/social-media/view", "/seo/view", "/email-whatsapp/view", "/portal", "/sign", "/timeline", "/privacy", "/terms", "/print"];

/**
 * Runs before the first paint: the loading screen shows once per browser tab, on Cream's own pages (sign-in
 * included). Otherwise the page is marked so the screen never appears, not even for a frame.
 */
export const SPLASH_BOOT_SCRIPT = `(function(){try{var d=document.documentElement,p=location.pathname,n=${JSON.stringify(NO_SPLASH)};for(var i=0;i<n.length;i++){if(p===n[i]||p.indexOf(n[i]+"/")===0){d.classList.add("cream-no-splash");return;}}if(sessionStorage.getItem("cream-splash")){d.classList.add("cream-no-splash");return;}sessionStorage.setItem("cream-splash","1");}catch(e){document.documentElement.classList.add("cream-no-splash");}})();`;

/**
 * Cream's loading screen when the app opens: a white screen where the logo is drawn in left to right with a
 * lime line sweeping under it, then the whole screen fades away. Pure CSS, so it plays while the app loads.
 */
export default function CreamSplash() {
  return (
    <div className="cream-splash" aria-hidden>
      <div className="cream-splash-mark">
        <Image src="/logos/cream-logo.png" alt="" width={1200} height={255} priority className="cream-splash-logo h-10 w-auto" />
        <span className="cream-splash-line" />
      </div>
    </div>
  );
}

/**
 * Phones: pop-ups must not jump straight into typing. A form opening with its first field focused (autoFocus or
 * .focus()) brings the keyboard up and iOS scrolls the sheet, hiding its top. On touch phones, Cream ignores
 * programmatic focus on text fields; tapping a field still focuses it as normal. A field (or a parent) marked
 * data-allow-focus keeps it.
 */
export const NO_AUTOFOCUS_SCRIPT = `(function(){try{if(!matchMedia("(max-width: 640px)").matches||!matchMedia("(pointer: coarse)").matches)return;var f=HTMLElement.prototype.focus,sel='input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=range]):not([type=color]):not([type=file]),textarea,select,[contenteditable="true"],[contenteditable=""]';HTMLElement.prototype.focus=function(o){if(this.matches&&this.matches(sel)&&!this.closest("[data-allow-focus]")&&document.activeElement!==this)return;return f.call(this,o)}}catch(e){}})();`;
