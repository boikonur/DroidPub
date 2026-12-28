// The platform boundary. Each adapter accepts calls and emits ordered events.
// See docs/PORTING.md for the lifecycle and watchdog requirements.
export class WindowsTransport {
  serial=0
  pending=new Map()
  constructor(bridge=globalThis.chrome?.webview) {
    this.bridge=bridge
    bridge?.addEventListener('message',({data:msg})=>{
      if (!msg || typeof msg!=='object')return
      if (msg.kind) {
        if(msg.kind==='lost'){
          for(const [n,p] of this.pending){
            if(p.id!==msg.id || p.op==='close')continue
            clearTimeout(p.timer)
            this.pending.delete(n)
            p.reject(Error(msg.reason||'Bluetooth connection lost.'))
          }
        }
        return this.event?.(msg)
      }
      const pending=this.pending.get(msg.n)
      if (!pending) return
      this.pending.delete(msg.n)
      clearTimeout(pending.timer)
      if (msg.error) pending.reject(Error(msg.error))
      else if(pending.op==='inventory')pending.resolve(msg.inventory)
      else if(pending.op==='inspectMode')pending.resolve(msg.modeBytes)
      else pending.resolve(pending.op==='firmwareFile'?msg.archive:undefined)
    })
  }
  call(op, params={}) {
    if (!this.bridge) return Promise.reject(Error('Open DroidPub.exe to use Windows Bluetooth.'))
    return new Promise((resolve,reject)=>{
      const n=++this.serial
      const timer=setTimeout(()=>{
        this.pending.delete(n)
        reject(Error(op==='firmwareFile'?'Firmware download timed out.':'Bluetooth operation timed out. Reconnect the droid.'))
      },op==='connect'?23000:op==='firmwareFile'?30000:op==='inspectMode'?15000:5000)
      this.pending.set(n,{resolve,reject,timer,id:params.id,op})
      try { this.bridge.postMessage({n,op,...params}) }
      catch(e){clearTimeout(timer);this.pending.delete(n);reject(e)}
    })
  }
}
