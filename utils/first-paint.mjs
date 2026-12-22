// A small inline script (see pages/_document.js) that runs before the first
// paint. Pages are static, so the server cannot know today's date or who is
// visiting. This records just enough on <html> for the stylesheet to show the
// right banner straight away, instead of React inserting it later and pushing
// the page down. React takes over as soon as it starts.
//
//   data-campaign  upcoming | live | ended | closed   Barcode Challenge strip
//   data-visitor   member                             a session is stored here
//   data-promo     none | small | full                last featured-guide slot
//   --campaign-count                                  countdown wording
//
// It must agree with campaignPhase() and countdownLabel() in campaign.mjs;
// tests/first-paint.test.mjs compares the two for every day of the campaign.
import { CAMPAIGN } from './barcode-challenge/campaign.mjs';

export const CAMPAIGN_BANNER_KEY = `ut-campaign-banner-${CAMPAIGN.id}`;
export const PROMO_SLOT_KEY = 'ut-promo-slot';

export const firstPaintScript = `(function(){
var h=document.documentElement;
try{
var p={};new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).forEach(function(x){p[x.type]=x.value});
var t=p.year+'-'+p.month+'-'+p.day,l='${CAMPAIGN.launchDate}',e='${CAMPAIGN.endDate}';
var n=Math.round((Date.parse(l)-Date.parse(t))/864e5);
h.setAttribute('data-campaign',t<l?'upcoming':t<=e?'live':'ended');
h.style.setProperty('--campaign-count',JSON.stringify(n>1?n+' days to go':n===1?'Starts tomorrow':t<=e?'Day '+(1-n)+' of 30 \\u2014 it is not too late to join':''));
}catch(_){}
try{if(sessionStorage.getItem('${CAMPAIGN_BANNER_KEY}')==='closed')h.setAttribute('data-campaign','closed')}catch(_){}
try{if(localStorage.getItem('gotrue.user')||/(?:^|; )nf_jwt=/.test(document.cookie))h.setAttribute('data-visitor','member')}catch(_){}
try{var s=localStorage.getItem('${PROMO_SLOT_KEY}');if(s)h.setAttribute('data-promo',s)}catch(_){}
})()`;
