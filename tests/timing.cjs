'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.existsSync(path.join(__dirname,'../rhythm.js')) ? '..' : '../dist';
const R = require(`${app}/rhythm.js`);
const { Player, makeClick } = require(`${app}/audio.js`);
const pattern = (meter = '4/4', division = 1, mask = 1) => ({meter, division, mask});
const near = (one, two, e=1e-8) => assert.ok(Math.abs(one-two) <= e, `${one} versus ${two}`);

test('all meters, subdivisions and tempo extremes produce exact bars in irregular time windows', () => {
  for (const [meter,spec] of Object.entries(R.METERS)) for (const bpm of [20,37,96,137,299,300]) for (const division of [1,2,3,4]) {
    const clock = new R.Timeline(.053,bpm,pattern(meter,division));
    const count=spec.beats*division*5, end=clock.timeAt((count-.5)/division);
    const events=[];
    for (let t=0,i=0;t<end;i++) {
      const next=Math.min(end,t+[.031,.027,.017,.033][i%4]); events.push(...clock.events(t,next)); t=next;
    }
    assert.equal(events.length,count);
    events.forEach((event,i) => {
      near(event.time,.053+i*(60/bpm)/division);
      assert.equal(event.index,Math.floor(i/division)%spec.beats);
      assert.equal(event.voice,i%division?'sub':i%(spec.beats*division)?'beat':'accent');
    });
  }
});

test('an hour of simulated performance at 137 BPM accumulates no drift', () => {
  const clock=new R.Timeline(.05,137,pattern('9/8',3)); let count=0, last;
  for (let t=0; t<3600; t+=.0625) {
    for (const event of clock.events(t,t+.0625)) { near(event.time,.05+count*60/(137*3)); count++; last=event; }
  }
  assert.equal(count,Math.ceil((3600-.05)*137*3/60)); near(last.time,clock.timeAt((count-1)/3));
});

test('live tempo edits are phase-continuous, including before the first click and after pruning', () => {
  const clock=new R.Timeline(.1,60,pattern('4/4',4)); clock.changeTempo(120,.04); near(clock.timeAt(0),.1);
  for (const [time,bpm] of [[.29,45],[.29,300],[.3,80],[2.4,300],[5.42,20],[12.2,73]]) {
    const at=clock.positionAt(time); clock.changeTempo(bpm,time); near(clock.positionAt(time),at); near(clock.timeAt(at+1),time+60/bpm);
    clock.prune(time-2); near(clock.timeAt(clock.positionAt(time+.25)),time+.25);
  }
});

test('meter changes start on the next beat, while subdivisions and accents keep the current bar', () => {
  const c=new R.Timeline(0,60,pattern()); c.configurePattern(pattern('4/4',2,5),1.22);
  assert.deepEqual(c.events(2,3).map(e=>[e.index,e.voice]),[[2,'accent'],[2,'sub']]);
  c.configurePattern(pattern('3/4',1,1),2.35); c.configurePattern(pattern('6/8',3,1),2.6);
  assert.equal(c.frameAt(2.8).meter,'4/4');
  assert.deepEqual(c.events(3,5).map(e=>[e.index,e.voice]),[[0,'accent'],[0,'sub'],[0,'sub'],[1,'beat'],[1,'sub'],[1,'sub']]);
  c.configurePattern(pattern('3/4',1,1),5.1); c.configurePattern(pattern('6/8',3,1),5.2);
  assert.equal(c.frameAt(6.01).index,1);
});

test('tap tempo covers both boundaries, ignores switch bounce and recovers from pauses and outliers', () => {
  for (const bpm of [20,73,120,300]) { const t=new R.TapTempo(); assert.equal(t.tap(0),null); for(let i=1;i<=8;i++) assert.equal(t.tap(i*60000/bpm),bpm); }
  const t=new R.TapTempo(); assert.equal(t.tap(100),null); assert.equal(t.tap(125),null); assert.equal(t.tap(600),120);
  [1100,1600,2100,3100,3600].forEach(time=>t.tap(time)); assert.equal(t.tap(4100),120); assert.equal(t.tap(8000),null); assert.equal(t.tap(8750),80);
});

test('every timbre has finite, unclipped audio, quiet edges and audibly graded levels', () => {
  for (const rate of [44100,48000]) for (const sound of R.SOUNDS) {
    const rms=['accent','beat','sub'].map(voice=>{
      const buffer=makeClick(rate,sound,voice); assert.equal(Math.abs(buffer[0]),0); assert.equal(Math.abs(buffer.at(-1)),0);
      let sum=0; for(const value of buffer){ assert.ok(Number.isFinite(value)&&Math.abs(value)<1); sum+=value*value; }
      return Math.sqrt(sum/buffer.length);
    }); assert.ok(rms[0]>rms[1]&&rms[1]>rms[2]&&rms[2]>.03);
  }
});

class TestAudio {
  constructor(state='running'){ this.state=state; this.currentTime=0; this.sampleRate=44100; this.nodes=[]; }
  createGain(){ return {gain:{cancelScheduledValues(){},setValueAtTime(){},setTargetAtTime(){}},connect(){}}; }
  createBuffer(channels,length){ const data=new Float32Array(length); return {getChannelData:()=>data}; }
  createBufferSource(){ const n={connect(){},disconnect(){},start(t){this.time=t;},stop(){this.stopped=true;}}; this.nodes.push(n); return n; }
}
test('rescheduling drops superseded clicks, late wake-ups skip the past and stop cancels every node', async () => {
  const audio=new TestAudio(), cfg=R.settings({bpm:300}), states=[]; cfg.patterns['4/4'].division=4;
  const p=new Player(s=>states.push(s),()=>audio); await p.start(cfg);
  try {
    assert.equal(p.state,'playing'); assert.ok(audio.nodes.length>1); audio.currentTime=.03; cfg.bpm=120; p.edit(cfg,'tempo');
    const live=audio.nodes.filter(n=>!n.stopped).map(n=>n.time); assert.equal(new Set(live).size,live.length); near(live[0],.055);
    const before=audio.nodes.length; audio.currentTime=1.28;p.fill();
    assert.ok(audio.nodes.slice(before).every(n=>n.time>=1.286));
    audio.state='interrupted';audio.onstatechange();assert.equal(p.state,'idle');assert.equal(states.at(-1),'interrupted');
    assert.ok(audio.nodes.every(n=>n.stopped));
  } finally {p.stop();}
});
test('stale audio-resume completions cannot restart stopped sessions',async()=>{
  const ctx=new TestAudio('suspended'); let pending; ctx.resume=()=>new Promise(resolve=>{pending=resolve;});
  const p=new Player(()=>{},()=>ctx); const start=p.start(R.settings()); p.stop(); ctx.state='running'; pending(); await start;
  assert.equal(p.state,'idle'); assert.equal(ctx.nodes.length,0);
});
test('saved settings are bounded, per-meter preferences survive, all translations are complete',()=>{
  const cfg=R.settings({bpm:-5,meter:'invalid',sound:'invalid',patterns:{'6/8':{division:4,mask:9}},volume:400});
  assert.equal(cfg.bpm,20);assert.equal(cfg.meter,'4/4');assert.equal(cfg.volume,100);assert.deepEqual(cfg.patterns['6/8'],{division:4,mask:3});
  assert.deepEqual(R.settings().patterns['6/8'],{division:3,mask:1});assert.deepEqual(R.settings().patterns['4/4'],{division:1,mask:1});
  const locales=require(`${app}/i18n.js`), keys=Object.keys(locales['zh-CN']).sort();
  for(const copy of Object.values(locales)) assert.deepEqual(Object.keys(copy).sort(),keys);
});
