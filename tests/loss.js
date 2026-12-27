// WebView test only. Route controller traffic to the simulator, never to BLE.
window.err=[]
window.addEventListener('error',e=>err.push(e.message))
window.addEventListener('unhandledrejection',e=>err.push(String(e.reason)))
window.droidTransport={
  async call(op,p){
    if(op==='scan'){
      const {SimulatedTransport}=await import('./simulator.js')
      this.sim=new SimulatedTransport()
      this.sim.event=e=>this.event(e)
      for(const id of ['D2','Q5','BB','GB','DD-R','DD-BB'])this.event({kind:'found',id,name:id+'-TEST',rssi:-60})
      this.event({kind:'scanEnd'})
      return
    }
    if(op==='close') await new Promise(resolve=>setTimeout(resolve,300))
    return this.sim.call(op,p)
  }
}
window.dropLink=id=>{
  for(let i=0;i<2;i++)droidTransport.event({kind:'lost',id,reason:'Test disconnect'})
}
window.clickTest=q=>document.querySelector(q).click()

window.connectTestFleet=async()=>{
  clickTest('#connect')
  const waitFor=async selector=>{
    for(let i=0;i<100;i++){
      const button=document.querySelector(selector)
      if(button)return button
      await new Promise(resolve=>setTimeout(resolve,25))
    }
    throw Error('Missing test control '+selector)
  }
  for(const id of ['D2','Q5','BB','GB','DD-R','DD-BB']){
    const button=await waitFor('[data-link="'+id+'"]')
    button.click()
    if(id.startsWith('DD-')){
      const profile=id==='DD-R'?'wheels':'ball'
      const type=await waitFor('#depotType[open] [data-profile="'+profile+'"]')
      type.click()
    }
    await waitFor('[data-unlink="'+id+'"]')
  }
  clickTest('#close')
  clickTest('[data-target="D2"]')
}
