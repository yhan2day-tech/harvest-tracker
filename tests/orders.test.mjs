import test from "node:test";
import assert from "node:assert/strict";
import {weekFor,makePlan,makeOrder,reconcile} from "../orders.js";
const base={crop:"Lettuce",quantity:1,unit:"heads",status:"reserved",due:"2026-12-08",code:"ORD-1"};
const order=(d={})=>makeOrder({...base,...d},"o");
const batch=(p={},harvestDate="2026-12-07")=>({id:"b",harvestDate,orderPlan:{crop:"lettuce",expected:100,...p}});
test("weeks are Monday through Sunday, including year boundaries",()=>{
 assert.deepEqual(weekFor("2027-01-01"),{start:"2026-12-28",end:"2027-01-03"});
 assert.equal(weekFor("2026-02-30"),null);
});
test("crop balances show surplus, exact coverage and shortages separately",()=>{
 const r=reconcile([batch(),batch({crop:"Basil",expected:5}),batch({crop:"Okra",expected:12})],
 [order({quantity:30}),order({crop:"Basil",quantity:5}),order({crop:"Okra",quantity:20})],"2026-12-07");
 assert.deepEqual(r.crops.map(c=>[c.crop.toLowerCase(),c.status,c.balance]),[["basil","Enough",0],["lettuce","Surplus",70],["okra","Short",-8]]);
 assert.equal(r.supply,117);assert.equal(r.demand,55);assert.equal(r.shortages,1);
});
test("actual heads replace the expected figure, zero is valid, missing batches are shown",()=>{
 const r=reconcile([batch({actual:0}),{id:"blank",harvestDate:"2026-12-08"}],[order()],"2026-12-10");
 assert.equal(r.crops[0].balance,-1);assert.equal(r.crops[0].expected,0);
 assert.equal(r.unplanned.length,1);
 assert.equal(makePlan({crop:"Lettuce",expected:"0"}).expected,0);
});
test("packs, cancelled and fulfilled orders are treated distinctly",()=>{
 const r=reconcile([batch()],[order({unit:"packs",quantity:10,headsPerPack:3}),order({quantity:5,status:"fulfilled"}),order({quantity:99,status:"cancelled"}),order({quantity:99,due:"2026-12-14"})],"2026-12-10");
 assert.equal(r.crops[0].reserved,30);assert.equal(r.crops[0].fulfilled,5);
 assert.equal(r.crops[0].balance,65);assert.equal(r.crops[0].headsPerPack,3);assert.equal(r.weekOrders.length,3);
});
test("late supply is a timing gap even when weekly totals cover all orders",()=>{
 const r=reconcile([batch({expected:40},"2026-12-11")],[order({quantity:25})],"2026-12-10");
 assert.equal(r.crops[0].status,"Timing gap");assert.equal(r.crops[0].balance,15);assert.equal(r.crops[0].peakShort,25);
});
test("a batch recorded in a different actual week is counted only once",()=>{
 const b=batch({actual:40,actualDate:"2026-12-14"});
 assert.equal(reconcile([b],[],"2026-12-10").supply,0);
 assert.equal(reconcile([b],[],"2026-12-14").supply,40);
});
test("invalid input validation does not silently convert missing quantities to zero",()=>{
 assert.throws(()=>makePlan({crop:"Lettuce",expected:""}),/Enter expected/);
 assert.throws(()=>makePlan({crop:"Lettuce",expected:2,actualDate:"2026-12-08"}),/Enter actual/);
 assert.throws(()=>order({quantity:""}),/Enter a quantity/);
 assert.throws(()=>order({unit:"packs",headsPerPack:""}),/heads per pack/);
 assert.throws(()=>order({quantity:1.5}),/whole quantity/);
});
