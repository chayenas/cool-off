// The Cool-Off verdict: ONE set of rules for the page, the share card, the /t meta text and the Blink.
// Pure functions, no imports, no DOM. Functions import this file. public/index.html carries a mirrored copy
// between its VERDICT-BEGIN / VERDICT-END markers, written by `node scripts/sync-verdict.mjs`
// and checked by `node scripts/test-verdict.mjs` (same text, same results on saved candles).
// Scores and verdicts here are Cool-Off's own. They are not CoinGecko fields.

// Backtest (spikes/001-signal-oos): 199 CoinGecko "Solana Meme" tokens, hourly pool candles, checked out of sample.
// edge already counts orders that never filled as buying at the 6h close.
export const BASE = {n:675, lower:0.61, ci:'58-65%', median:-0.029, dip:-0.08, fill:0.57, edge:0.025, allLower:0.54, tokens:95, universe:199, days:113};
export const TH = 0.15, H = 6, DIP = BASE.dip;
// "Safe to wait on?" thresholds. Missing data is never red.
export const SAFE = {liqRed:20000, liqAmber:100000, ageRedDays:1, ageAmberDays:3, topRed:50, topAmber:30, gtRed:30, gtAmber:50, estDays:30, estLiq:1e6};
// Holder share is capped at amber for an established pool (30+ days old and $1M+ inside): there the big wallets are
// usually exchanges, team locks or the pool itself, and CoinGecko's top-10 figure does not tell them apart.
export const WORD = {cool:'Cool off.', hot:'Hot.', clear:'No pump.', avoid:'Don\u2019t buy at all.'};

export const candleAt = (rows,t) => {let lo=0,hi=rows.length;while(lo<hi){const md=(lo+hi)>>1;if(rows[md][0]<=t)lo=md+1;else hi=md}return lo?rows[lo-1]:null};
export const median = a => {const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};

// every past moment the pool was up 15%+ in six hours (one per 6h), with what happened in the next six
export function events(o){
  const ev=[]; let last=-1e12;
  for(let i=H;i<o.length-H;i++){
    if(o[i+H][0]-o[i][0]!==H*3600 || o[i][0]-o[i-H][0]!==H*3600) continue;
    const pump=o[i][4]/o[i-H][4]-1; if(pump<TH || o[i][0]-last<H*3600) continue;
    last=o[i][0]; let lo=Infinity; for(let k=i+1;k<=i+H;k++) lo=Math.min(lo,o[k][3]);
    ev.push({i,ts:o[i][0],pump,fwd:o[i+H][4]/o[i][4]-1,dip:lo/o[i][4]-1});
  }
  return ev;
}

const money = v => v>=1e9? '$'+(v/1e9).toFixed(1)+'B' : v>=1e6? '$'+(v/1e6).toFixed(1)+'M' : v>=1e3? '$'+Math.round(v/1e3)+'k' : '$'+Math.round(v);
const num = v => v===null||v===undefined||v===''||!isFinite(+v) ? null : +v;

// in: {reserveUsd, createdAt (ISO string or ms), top10 (percent), gtScore}, any of them may be missing
// out: three chips (level green / amber / red / na) and the list of red reasons
export function safety(inp, now){
  inp=inp||{}; now=now||Date.now();
  const chips=[], red=[];
  const liq=num(inp.reserveUsd);
  if(liq===null) chips.push({key:'liq',label:'Liquidity',level:'na',value:'n/a',text:'No data'});
  else { const level=liq<SAFE.liqRed?'red':liq<SAFE.liqAmber?'amber':'green';
    chips.push({key:'liq',label:'Liquidity',level,value:money(liq),text:level==='red'?'Too thin. You may not get out.':level==='amber'?'Thin. Keep it small.':'Enough to get in and out'});
    if(level==='red') red.push('its pool holds only '+money(liq)); }
  const t=inp.createdAt?(typeof inp.createdAt==='number'?inp.createdAt:Date.parse(inp.createdAt)):NaN;
  if(!isFinite(t)) chips.push({key:'age',label:'Pool age',level:'na',value:'n/a',text:'No data'});
  else { const d=Math.max(0,(now-t)/864e5), level=d<SAFE.ageRedDays?'red':d<SAFE.ageAmberDays?'amber':'green';
    const value=d<1?Math.max(1,Math.round(d*24))+'h':d<60?Math.floor(d)+(Math.floor(d)===1?' day':' days'):d<730?Math.round(d/30)+' months':Math.round(d/365)+' years';
    chips.push({key:'age',label:'Pool age',level,value,text:level==='red'?'Brand new. Anything can happen.':level==='amber'?'Young. Not tested by our numbers.':'Has been trading a while'});
    if(level==='red') red.push('the pool is less than a day old'); }
  const top=num(inp.top10), gs=num(inp.gtScore);
  if(top!==null){ const est=isFinite(t) && (now-t)/864e5>=SAFE.estDays && liq!==null && liq>=SAFE.estLiq;
    const level=top>SAFE.topRed?(est?'amber':'red'):top>SAFE.topAmber?'amber':'green';
    chips.push({key:'hold',label:'Top 10 holders',level,value:Math.round(top)+'%',text:level==='red'?'A few wallets own most of it':level==='amber'?(top>SAFE.topRed?'Concentrated, but a big old pool':'Fairly concentrated'):'Spread across many wallets'});
    if(level==='red') red.push('ten wallets hold '+Math.round(top)+'% of it'); }
  else if(gs!==null){ const level=gs<SAFE.gtRed?'red':gs<SAFE.gtAmber?'amber':'green';
    chips.push({key:'hold',label:'GT Score',level,value:String(Math.round(gs)),text:level==='red'?'Very low score on CoinGecko':level==='amber'?'Middling score on CoinGecko':'Solid score on CoinGecko'});
    if(level==='red') red.push('its GT Score on CoinGecko is '+Math.round(gs)); }
  else chips.push({key:'hold',label:'Top 10 holders',level:'na',value:'n/a',text:'No data'});
  return {chips, red, ok:!red.length, reason:red.length?(r=>r[0].toUpperCase()+r.slice(1))(red.join(' and '))+'.':''};
}

// o: hourly candles [ts,o,h,l,c,v] sorted oldest first. price: live price (falls back to the last close).
// safe: the input of safety(). Returns everything the page, the card and the Blink print.
export function verdict(o, price, safe, now){
  if(!o || o.length<H+2) throw new Error('Not enough history yet for this pool');
  const last=o[o.length-1]; price=+price||last[4];
  const ref=candleAt(o,last[0]-H*3600);
  if(!ref || last[0]-H*3600-ref[0]>2*3600) throw new Error('Gap in this pool\'s recent candles, try again in an hour');
  const ch6=price/ref[4]-1;
  if(!isFinite(ch6) || !(price>0)) throw new Error('No usable price for this pool');
  const ev=events(o), own=ev.length>=5, cheaper=ev.filter(e=>e.fwd<0).length;
  const lower=own? cheaper/ev.length : BASE.lower, med=own? median(ev.map(e=>e.fwd)) : BASE.median;
  const pumped=ch6>=TH, runner=pumped && own && lower<BASE.allLower;
  const sf=safety(safe, now);
  const code=!sf.ok? 'avoid' : pumped? (runner?'hot':'cool') : 'clear';
  return {code, word:WORD[code], heat:code==='clear'?'cold':'hot', pumped, runner, ch6, price, wait:price*(1+DIP), refTs:ref[0],
    ev, own, lower, med, pumps:ev.length, cheaper, safety:sf, canOrder:sf.ok};
}
