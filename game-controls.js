export function normalizeMix(mix={}){
 const clamp=v=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):1;
 return {voice:clamp(mix.voice),background:clamp(mix.background)};
}
export function previousLineIndex(index){return Math.max(0,index-1);}

// Keep one history entry during a game; remove it when leaving the game.
export class GameBackGuard {
 constructor(browser,onBack){this.browser=browser;this.onBack=onBack;this.key='dpm-game';this.active=false;this.leaving=false;this.wanted=false;browser.addEventListener('popstate',()=>this.pop());}
 setActive(active){
  this.wanted=active;if(this.leaving)return;
  if(active&&!this.active){this.active=true;this.browser.history.pushState({dpmGuard:this.key},'');}
  else if(!active&&this.active){this.active=false;if(this.browser.history.state?.dpmGuard===this.key){this.leaving=true;this.browser.history.back();}}
 }
 pop(){
  if(this.leaving){this.leaving=false;this.setActive(this.wanted);return;}
  if(!this.active)return;
  this.browser.history.pushState({dpmGuard:this.key},'');this.onBack();
 }
}
