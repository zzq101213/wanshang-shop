import test from 'node:test'
import assert from 'node:assert'
import { products } from '../src/common/config/products.js'
import { balanceConfig } from '../src/common/config/balance.js'
import { fullEditionConfig } from '../src/common/config/edition.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { beginBasicDay, startBusiness, applyOrderOutcome, completeBusiness, applySettlement, continueAfterSettlement } from '../src/common/core/gameFlow.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'
import { calcInventoryWeight } from '../src/common/core/economy.js'

function getCap(state) { return state.upgrades.extendedShelf ? balanceConfig.initialShelfWeight + balanceConfig.extendedShelfWeightBonus : balanceConfig.initialShelfWeight }

test('inventory buildup 30-day (20 seeds)', () => {
  console.log('\n=== Inventory 30-Day ===')
  console.log('Strategy     W10%  W20%  W30%  Blk%   EndCoins')

  for (const [label, buyQty] of [['Conservative',1],['Normal',2],['Hoarder',3]]) {
    let tw10=0,tw20=0,tw30=0,tblock=0,tcoins=0,n=0
    for (let s=0; s<20; s++) {
      let st=createDefaultGameState(fullEditionConfig)
      st.coins=300; let blk=0
      for (let d=1; d<=30; d++) {
        const p=beginBasicDay(st,s*1000+d,fullEditionConfig)
        if(!p.ok){blk+=30-d+1;break}
        st=p.state
        const plan=st.currentDay.customerPlan
        const cnt={}
        for(const o of plan) for(const it of(o.items||[{productId:o.productId}])) if(it&&it.productId) cnt[it.productId]=(cnt[it.productId]||0)+1
        const shf=Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,4).map(e=>e[0])
        while(shf.length<4){for(const pid of Object.keys(products)){if(shf.length>=4)break;if(!shf.includes(pid))shf.push(pid)}}
        st.currentDay.shelfProductIds=shf
        const cap=getCap(st); const used=calcInventoryWeight(st.inventory); const rem=cap-used
        const pp={}; let al=0
        for(const pid of shf){const c=products[pid]?products[pid].capacityCost||1:1;const q=Math.min(buyQty,Math.floor((rem-al)/c));if(q>0){pp[pid]=q;al+=q*c}}
        const biz=startBusiness(st,pp,fullEditionConfig)
        if(biz.ok){st=biz.state}else{blk++;const mp={};for(const pid of shf.slice(0,2))mp[pid]=1;const r2=startBusiness(st,mp,fullEditionConfig);if(r2.ok)st=r2.state}
        for(const o of plan){const out=resolveOrder({selectedProductId:null,order:o,inventory:st.inventory,shelfProductIds:st.currentDay.shelfProductIds,context:{day:st.day,eventId:st.currentDay.eventId,elapsedSeconds:1,popularity:st.popularity}});if(out.result==='SUCCESS'){const ap=applyOrderOutcome(st,out);if(ap.ok&&ap.state)st=ap.state}}
        st=applySettlement(completeBusiness(st).state).state
        const w=calcInventoryWeight(st.inventory)
        if(d===10)tw10+=w/Math.max(1,getCap(st))*100
        if(d===20)tw20+=w/Math.max(1,getCap(st))*100
        if(d===30){tw30+=w/Math.max(1,getCap(st))*100;tcoins+=st.coins}
        n++
        if(st.day<st.maxDay){const nxt=continueAfterSettlement(st);if(nxt.ok)st=nxt.state;else break}
      }
      tblock+=blk
    }
    console.log(`${label.padEnd(14)} ${(tw10/n).toFixed(0).padStart(4)}% ${(tw20/n).toFixed(0).padStart(4)}% ${(tw30/n).toFixed(0).padStart(4)}% ${(tblock/(20*30)*100).toFixed(1).padStart(4)}% ${tcoins.toFixed(0).padStart(8)}`)
  }
  assert.ok(true)
})
