/** Generate the fixed generic lesson traces with the pinned owner, not JS.
 * Run with an explicit source checkout and output file. CI checks provenance.
 */
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {buildDirectorSteps,lessonDraft,LESSONS} from '../apps/web/src/lib/visual-sequence-author.ts';
import {readDirectorTimeline} from '../apps/web/src/lib/visual-director-timeline.ts';
const owner=resolve(process.argv[2]);
const expected='1cd2d4ba5b86dba428a89e18b1e31317db82cc6b';
assert.equal(execFileSync('git',['-C',owner,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),expected);
const temp=mkdtempSync(join(tmpdir(),'visual-demo-'));
try {
 const bundle={schema_version:'console.visual.sequence-lesson-demos.v0.1-candidate',owner_commit:expected,robot_id:'preview-demo',traces:{}};
 for(const [index,lesson] of LESSONS.entries()){
  const steps=buildDirectorSteps(lessonDraft(bundle.robot_id,lesson.id),(index+1).toString(16).padStart(32,'0'));
  const file=join(temp,lesson.id+'.input.json');
  writeFileSync(file,JSON.stringify(steps));
  const raw=execFileSync('python3',[join(owner,'scripts/expression_director_preview.py'),'--input',file],{encoding:'utf8',timeout:20000});
  bundle.traces[lesson.id]=readDirectorTimeline(raw,bundle.robot_id);
 }
 const output=JSON.stringify(bundle,null,2)+'\n';
 if(process.argv[3]==='--check') {
  const filename=resolve(process.argv[4]);
  assert.deepEqual(JSON.parse(readFileSync(filename,'utf8')),bundle,'Regenerate the demo traces with the exact owner if the lesson inputs change.');
  console.log('GUIDED DEMOS: pinned canonical trace bundle matches all three lessons');
 } else if(process.argv[3]==='--emit-base64'){
  const encoded=Buffer.from(output).toString('base64');
  for(let i=0;i<encoded.length;i+=3000) console.log('GUIDED_DEMO_CHUNK '+String(i/3000).padStart(4,'0')+' '+encoded.slice(i,i+3000));
  console.log('GUIDED_DEMO_COMPLETE '+Math.ceil(encoded.length/3000));
 }else{
  if(!process.argv[3])throw Error('Explicit output file required');
  writeFileSync(resolve(process.argv[3]),output,{flag:'wx'});
 }
}finally{rmSync(temp,{recursive:true,force:true});}
