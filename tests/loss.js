// WebView test only. Route controller traffic to the simulator, never to BLE.
window.err=[]
window.addEventListener('error',e=>err.push(e.message))
window.addEventListener('unhandledrejection',e=>err.push(String(e.reason)))
window.droidTransport={
  async call(op,p){
    if(op==='scan'){
      const {DemoTransport}=await import('./transport.js')
      this.sim=new DemoTransport()
      this.sim.event=e=>this.event(e)
      for(const id of ['D2','DD-R'])this.event({kind:'found',id,name:id+'-TEST',rssi:-60})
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
