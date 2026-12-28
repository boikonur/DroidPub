import assert from 'node:assert/strict'
import {compileDepot,greeting,playSlot} from '../app/depot-script.js'
import {DepotUnit} from '../app/depot.js'

// Captured acknowledged packets from the power-cycle verified slot 20 upload.
const expected=[
  '25000c421400','27420f444401a001','27420f4444001004',
  '2b420f48440200910028015e','2b420f484402000000280140',
  '2b420f48440280910028028a','2b420f484402000000280190',
  '27420f4444001002','27420f444401a001','2742054402000028','25000c420001'
]
const plan=compileDepot(greeting(),20)
assert.deepEqual(plan.packets.map(p=>Buffer.from(p).toString('hex')),expected)
assert.equal(plan.ms,7720)
assert.deepEqual(playSlot(127),[37,0,12,66,127,2])
assert.deepEqual(compileDepot([{type:'delay',ms:1234}],21).packets[1],[37,66,13,66,4,210])
for(const id of [19,128,20.5,NaN])assert.throws(()=>playSlot(id))
for(const bad of [[],[{type:'delay',ms:0}],[{type:'sound',sound:8}],[{type:'left',ms:Infinity}],Array(50).fill({type:'center'})])
  assert.throws(()=>compileDepot(bad,20))
const sent=[]
const unit=new DepotUnit({async call(op,{packet}){
  assert.equal(op,'write')
  sent.push(packet)
  if(sent.length===2)throw Error('Lost link')
}},{id:'test'},()=>{})
unit.active=true
unit.profile='ball'
await assert.rejects(unit.uploadStudio(greeting(),20))
await assert.rejects(unit.playStudio(20))
unit.profile='wheels'
const upload=unit.uploadStudio(greeting(),20)
unit.enqueue('keep',[[1]])
await assert.rejects(unit.playStudio(21))
await assert.rejects(upload,/Upload incomplete/)
assert.deepEqual(sent,plan.packets.slice(0,2))
await assert.rejects(unit.playStudio(20),/Power-cycle/)
console.log('PASS Depot Studio capture parity, boundaries, write isolation and failure handling')
