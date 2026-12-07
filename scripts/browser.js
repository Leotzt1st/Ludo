import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {createArenaServer} from '../apps/server/index.js'
import {generateBoard} from '../packages/board-generator/index.js'

const app=await createArenaServer({dataDir:':memory:'})
app.server.listen(0,'127.0.0.1')
await once(app.server,'listening')
const base='http://127.0.0.1:'+app.server.address().port
const evidence=process.argv.includes('--evidence') ? 'docs/evidence' : null
let browser
const errors=[]
const browserVersion=() => browser.version()
function guard(page) {
  page.on('pageerror',(error) => errors.push(error.message))
  page.on('console',(entry) => {
    if (entry.type()==='error' && /Content Security Policy/i.test(entry.text())) errors.push(entry.text())
  })
}
async function ready(page) {
  await page.getByRole('heading',{name:'Prepare a partida'}).waitFor()
  await page.locator('.board').waitFor()
}
async function capture(page,name) {
  if (evidence) await page.screenshot({path:evidence+'/'+name+'.png',fullPage:true})
}
try {
  assert.equal((await fetch(base+'/healthz')).status,200)
  if (evidence) await mkdir(evidence,{recursive:true})
  const executablePath=process.env.LUDO_CHROMIUM || '/usr/bin/chromium'
  browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox']})
  const desktop=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'})
  const page=await desktop.newPage()
  guard(page)
  await page.goto(base)
  await ready(page)
  await page.evaluate(() => document.fonts.ready)
  await capture(page,'desktop')
  const geometry=[]
  for (let n=2;n<=8;n++) {
    await page.getByRole('button',{name:String(n),exact:true}).click()
    const board=generateBoard(n)
    const visual=await page.locator('.board [data-cell]').evaluateAll((cells) =>
      cells.map((cell) => ({id:cell.dataset.cell,safe:cell.dataset.safe === 'true'})))
    assert.equal(visual.length,board.trackLength+n*10)
    assert.equal(new Set(visual.map(({id}) => id)).size,visual.length)
    assert.deepEqual(visual.filter(({safe}) => safe).map(({id}) => id),board.safeCells.map(({id}) => id))
    geometry.push({players:n,track:board.trackLength,safe:board.safeCells.length,
      starts:board.players.map(({start}) => start),entry:board.players.map(({entry}) => entry),
      playerSpacing:board.trackLength/n,home:5,finish:1,renderedCells:visual.length})
    console.log('SVG validado com '+n+' jogadores')
  }
  await capture(page,'octogonal')
  await page.getByRole('button',{name:'2',exact:true}).click()
  await page.getByLabel('Modo de jogo').selectOption('quick')
  await page.getByLabel('Começar com uma peça em jogo').check()
  await page.getByRole('button',{name:'Iniciar partida'}).click()
  await page.getByRole('heading',{name:'Sua partida'}).waitFor()
  await page.getByRole('button',{name:'Lançar dado'}).focus()
  await page.keyboard.press('Enter')
  const move=page.locator('.move-list button').first()
  await move.waitFor()
  await move.focus()
  await page.keyboard.press('Enter')
  await page.getByText('Histórico de jogadas').click()
  assert.ok(await page.locator('.history li').count()>=2)
  await page.getByRole('button',{name:'Salvar e sair'}).click()
  await page.getByRole('button',{name:'Continuar partida salva'}).waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await desktop.setOffline(true)
  await page.reload()
  await ready(page)
  await page.getByRole('button',{name:'Continuar partida salva'}).click()
  await page.getByRole('button',{name:'Lançar dado'}).waitFor()
  await page.getByRole('button',{name:'Lançar dado'}).click()
  await page.locator('.move-list button').first().click()
  console.log('Partida local por teclado, salvamento e continuação offline validados')

  const firstContext=await browser.newContext({viewport:{width:1120,height:900}})
  const mobileContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1})
  const first=await firstContext.newPage()
  const mobile=await mobileContext.newPage()
  guard(first)
  guard(mobile)
  await first.goto(base)
  await first.getByRole('button',{name:'Online',exact:true}).click()
  await first.getByLabel('Seu nome').fill('Navegador A')
  await first.getByRole('button',{name:'Criar sala'}).click()
  const code=await first.locator('.room-code strong').textContent()
  assert.match(code,/^[A-Z2-9]{8}$/)
  await mobile.goto(base+'/?sala='+code)
  await mobile.getByLabel('Seu nome').fill('Navegador B')
  assert.equal(await mobile.getByLabel('Código da sala').inputValue(),code)
  await mobile.getByRole('button',{name:'Entrar na sala'}).click()
  await mobile.getByRole('heading',{name:'Lobby'}).waitFor()
  await first.getByRole('button',{name:'Adicionar',exact:true}).click()
  await first.getByRole('button',{name:'Prontidão de Navegador A'}).click()
  await first.getByRole('button',{name:'Prontidão de Jogador 3'}).click()
  await mobile.getByRole('button',{name:'Prontidão de Navegador B'}).click()
  await first.getByRole('button',{name:'Iniciar partida'}).click()
  await mobile.getByRole('heading',{name:'Sua partida'}).waitFor()
  assert.equal(await mobile.locator('.game-seats > div').count(),3)
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth===innerWidth))
  await mobile.reload()
  await mobile.getByRole('button',{name:'Online',exact:true}).click()
  await mobile.getByRole('heading',{name:'Sua partida'}).waitFor()
  await capture(mobile,'mobile')
  await mobile.getByRole('button',{name:'Ampliar tabuleiro'}).click()
  assert.equal(await mobile.locator('.zoom-controls span').textContent(),'125%')
  assert.deepEqual(errors,[])
  console.log('Convite por URL, lobby híbrido, sincronização e reconexão em Chromium '+browserVersion())
  if (evidence) await writeFile(evidence+'/geometry.json',JSON.stringify(geometry,null,2)+'\n')
} finally {
  await browser?.close()
  await app.close()
}
