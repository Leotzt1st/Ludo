import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createArenaServer} from '../apps/server/index.js'

const browserPath=process.env.LUDO_FIREFOX || 'firefox-esr'
const profile=await mkdtemp(join(tmpdir(),'arena-firefox-profile-'))
const app=await createArenaServer({dataDir:':memory:'})
app.server.listen(0,'127.0.0.1')
await once(app.server,'listening')
const url='http://127.0.0.1:'+app.server.address().port
let browser,socket
try {
  browser=spawn(browserPath,['--headless','--no-remote','--profile',profile,'--remote-debugging-port','0','about:blank'],{env:{...process.env,XDG_CACHE_HOME:profile}})
  const endpoint=await new Promise((resolve,reject) => {
    let output=''
    const time=setTimeout(() => reject(new Error('WebDriver BiDi indisponível. '+output)),15_000)
    browser.stderr.on('data',(chunk) => {
      output+=chunk
      const match=output.match(/WebDriver BiDi listening on (ws:\/\/127\.0\.0\.1:\d+)/)
      if (match) {clearTimeout(time);resolve(match[1])}
    })
    browser.once('exit',() => {clearTimeout(time);reject(new Error(output))})
    browser.once('error',(error) => {clearTimeout(time);reject(error)})
  })
  socket=new WebSocket(endpoint+'/session')
  const connected=AbortSignal.timeout(5000)
  await once(socket,'open',{signal:connected})
  let id=0
  const calls=new Map()
  socket.addEventListener('message',(message) => {
    const packet=JSON.parse(message.data)
    const handler=calls.get(packet.id)
    if (!handler) return
    calls.delete(packet.id)
    clearTimeout(handler.time)
    if(packet.error) handler.reject(new Error(packet.error+' '+packet.message))
    else handler.resolve(packet.result)
  })
  const command=(method,params={}) => new Promise((resolve,reject) => {
    const current=++id
    const time=setTimeout(() => {calls.delete(current);reject(new Error('Timeout: '+method))},9000)
    calls.set(current,{resolve,reject,time})
    socket.send(JSON.stringify({id:current,method,params}))
  })
  const session=await command('session.new',{capabilities:{alwaysMatch:{}}})
  const {context}=await command('browsingContext.create',{type:'tab'})
  await command('browsingContext.navigate',{context,url,wait:'complete'})
  const evaluate=async (expression) => {
    const result=await command('script.evaluate',{expression,target:{context},awaitPromise:true,userActivation:true})
    if (result.type==='exception') throw new Error(result.exceptionDetails.text)
    return result.result.value
  }
  const wait=async (expression) => {
    for(let i=0;i<30;i++){
      if(await evaluate(expression)) return
      await new Promise((resolve) => setTimeout(resolve,100))
    }
    throw new Error('Estado não encontrado: '+expression)
  }
  await wait("document.querySelectorAll('.board [data-safe]').length === 16")
  assert.equal(await evaluate("document.querySelectorAll('.board [data-token]').length"),16)
  await evaluate("document.getElementById('count-2').click()")
  await wait("document.querySelectorAll('.board [data-token]').length === 8")
  await evaluate("document.querySelector('.mode-field select').value='quick';document.querySelector('.mode-field select').dispatchEvent(new Event('change',{bubbles:true}))")
  await wait("document.querySelector('.checkbox input') !== null")
  await evaluate("document.querySelector('.checkbox input').click();document.querySelector('.start').click()")
  await wait("Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Lançar dado'))")
  await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Lançar dado')).click()")
  await wait("document.querySelector('.move-list button') !== null")
  await evaluate("document.querySelector('.move-list button').click()")
  await wait("document.querySelectorAll('.history li').length>=2")
  await wait("navigator.serviceWorker.controller !== null")
  console.log('Firefox '+session.capabilities.browserVersion+': SVG, jogo local e ativação do Service Worker aprovados.')
  await command('session.end')
} finally {
  socket?.close()
  if(browser && browser.exitCode===null){
    const closed=once(browser,'exit')
    browser.kill()
    await closed
  }
  await app.close()
  await rm(profile,{recursive:true,force:true})
}
