import { GoRules } from '../lib/game/rules'
import { CellValue } from '../lib/types/game'

const B = 1 as CellValue
const W = 2 as CellValue

function place(size: number, stones: [number, number, number][]): CellValue[][] {
  const b: CellValue[][] = Array.from({ length: size }, () => Array<CellValue>(size).fill(0))
  for (const [x, y, c] of stones) if (x>=0&&x<size&&y>=0&&y<size) b[y][x]=c as CellValue
  return b
}
function cap(b: CellValue[][], m: 'black'|'white') {
  const size=b.length; const out:string[]=[]
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){if(b[y][x]!==0)continue;const r=new GoRules(size);r.loadState(b);if(!r.isValidMove(x,y,m))continue;const res=r.placeStone(x,y,m);if(res.captured.length>0)out.push(`(${x},${y})提${res.captured.length}`)}
  return out
}
function eyes(b: CellValue[][], c: CellValue){const size=b.length;let n=0;for(let y=0;y<size;y++)for(let x=0;x<size;x++){if(b[y][x]!==0)continue;let ok=true;for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]as[number,number][]){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=size||ny>=size)continue;if(b[ny][nx]!==c){ok=false;break}}if(ok)n++}return n}

// 平移已验证形到 (ox,oy)，验证仍正确
type Shape = { kind:'capture'|'live'; stones:[number,number,number][]; ans:[number,number] }

const SHAPES: Shape[] = [
  // 角部对杀：白(0,1)(1,0) 黑围，答案(0,0)提2
  { kind:'capture', ans:[0,0], stones:[[0,1,W],[1,0,W],[0,2,B],[1,1,B],[2,0,B],[2,1,B],[1,2,B]] },
  // 角白L3：白(0,1)(0,2)(1,0) 答案(0,0)提3
  { kind:'capture', ans:[0,0], stones:[[0,1,W],[0,2,W],[1,0,W],[0,3,B],[1,1,B],[1,2,B],[2,0,B],[2,1,B],[2,2,B]] },
  // 角白角：白(0,1)(1,1)(1,0) 答案(0,0)提3
  { kind:'capture', ans:[0,0], stones:[[0,1,W],[1,1,W],[1,0,W],[0,2,B],[1,2,B],[2,0,B],[2,1,B],[2,2,B]] },
  // life-A 角直三：黑(1,1)(1,2)(1,3) 白框，答案(0,2)眼2
  { kind:'live', ans:[0,2], stones:[[1,1,B],[1,2,B],[1,3,B],[0,0,B],[0,4,B],[1,0,B],[1,4,B]] },
  // life-B 边直三：黑(0,3)(0,4)(0,5) 白框，答案(1,4)眼2
  { kind:'live', ans:[1,4], stones:[[0,3,B],[0,4,B],[0,5,B],[2,3,B],[2,4,B],[2,5,B],[1,2,B],[1,6,B]] },
  // life-C 角板六：黑(1,1)(1,2)(1,3)(2,1)(2,2)(2,3) 白框，答案(1,0)眼2
  { kind:'live', ans:[1,0], stones:[[1,1,B],[1,2,B],[1,3,B],[2,1,B],[2,2,B],[2,3,B],[0,1,B],[0,3,B],[3,1,B],[3,3,B]] },
  // life-D 边板六：黑(0,4)(0,5)(0,6) 白框，答案(1,5)眼2
  { kind:'live', ans:[1,5], stones:[[0,4,B],[0,5,B],[0,6,B],[2,4,B],[2,5,B],[2,6,B],[1,3,B],[1,7,B]] },
  // life-E 角弯三：黑(1,1)(1,2)(2,1) 白框，答案(1,0)眼2
  { kind:'live', ans:[1,0], stones:[[1,1,B],[1,2,B],[2,1,B],[0,1,B],[0,3,B],[2,3,B],[3,1,B]] },
]

const OFFSETS: [number,number][] = [[0,0],[3,0],[0,3],[3,3],[6,6]]

let allOk = true
for (const s of SHAPES) {
  for (const [ox,oy] of OFFSETS) {
    const shifted = s.stones.map(([x,y,c])=>[x+ox,y+oy,c] as [number,number,number]).filter(([x,y])=>x<9&&y<9&&x>=0&&y>=0)
    const b = place(9, shifted)
    let ok = false; let info=''
    if (s.kind==='capture') {
      const p = [[s.ans[0]+ox, s.ans[1]+oy] as [number,number]]
      // 验证任一答案点能提子
      for (const [ax,ay] of p) {
        const r=new GoRules(9); r.loadState(b)
        if (r.isValidMove(ax,ay,'black')) { const res=r.placeStone(ax,ay,'black'); if(res.captured.length>0){ok=true;info=`提${res.captured.length}`;break} }
      }
    } else {
      const [ax,ay]=[s.ans[0]+ox,s.ans[1]+oy]
      const r=new GoRules(9); r.loadState(b)
      if (r.isValidMove(ax,ay,'black')) { r.placeStone(ax,ay,'black'); const e=eyes(r.getBoard(),B); if(e>=2){ok=true;info=`眼${e}`} }
    }
    if (!ok) { allOk=false; console.log(`❌ ${s.kind} off(${ox},${oy}) ${info}`) }
  }
}
console.log(allOk ? '✅ 所有平移形验证通过' : '❌ 有失败')
