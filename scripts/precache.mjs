import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const entries=[...(await readdir('dist/assets')).map(x=>'./assets/'+x),...(await readdir('dist/markers')).map(x=>'./markers/'+x)].sort()
const stamp=createHash('sha256').update(entries.join('\n')).update(await readFile('dist/data/darkwater.mapdata')).update(await readFile('dist/markers/PointIconZenkovKey.png')).digest('hex').slice(0,12)
const file='dist/sw.js'
const text=await readFile(file,'utf8')
await writeFile(file,text.replace("'zenkov-v1'",JSON.stringify('zenkov-'+stamp)).replace("cache.addAll(['./'",'cache.addAll(['+entries.map(x=>JSON.stringify(x)).join(',')+",'./'"))
