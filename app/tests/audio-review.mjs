import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import os from 'node:os';import path from 'node:path';
const dir=await mkdtemp(path.join(os.tmpdir(),'motion-review-'));const require=createRequire(import.meta.url);
try{
 await build({entryPoints:['src/lib/audio-review.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'review.cjs'),logLevel:'silent'});
 const {scriptDifferences,auditionSpans,addReviewCandidate,reviewPackage,importReviewPackage}=require(path.join(dir,'review.cjs'));
 const a={version:1,audioSha256:'a'.repeat(64),duration:10,cues:[{text:'需要建立统一的资料库',start:0,end:2},{text:'我们需要每年删掉客户',start:4,end:6}],candidates:[{id:'p1',kind:'pause',start:2,end:3,reason:'停顿'},{id:'p2',kind:'pause',start:2.5,end:4,reason:'重叠'}],scope:'test'};
 const script='需要建立统一的资料库。我们需要每天跟进客户。';const hints=scriptDifferences(script,a);assert.equal(hints.length,1);assert.equal(hints[0].start,4);assert(hints[0].expected.includes('每天跟进客户'));assert.equal(a.candidates.length,2);
 assert.deepEqual(auditionSpans(a,['p1','p2'],1,7,true),[[1,2],[4,7]]);assert.deepEqual(auditionSpans(a,['p1'],1,7,false),[[1,7]]);assert.deepEqual(auditionSpans(a,['p1','p2'],2,4,true),[]);assert.throws(()=>auditionSpans(a,[],NaN,4,true));
 const manual=addReviewCandidate(a,{id:'manual1',kind:'retake',reviewKind:'breath',start:7,end:7.4,reason:'换气'});assert.equal(manual.candidates.length,3);assert.throws(()=>addReviewCandidate(a,{id:'bad',kind:'retake',reviewKind:'mistake',start:9,end:12,reason:'越界'}));
 const context={projectId:'p',audioRevision:2,scriptRevision:1,scriptText:script};const pack=reviewPackage(context,manual,['manual1']);const imported=importReviewPackage(JSON.stringify(pack),context,a.audioSha256,10);assert.deepEqual(imported.proposedIds,['manual1']);assert(!('selectedIds' in imported));
 for(const change of [{projectId:'q'},{audioRevision:3},{scriptRevision:2},{scriptText:'changed'}])assert.throws(()=>importReviewPackage(JSON.stringify({...pack,...change}),context,a.audioSha256,10));
 assert.throws(()=>importReviewPackage(JSON.stringify(pack),context,'b'.repeat(64),10));assert.throws(()=>importReviewPackage(JSON.stringify(pack),context,a.audioSha256,20));assert.throws(()=>importReviewPackage(JSON.stringify({...pack,proposedDeleteIds:['absent']}),context,a.audioSha256,10));
 assert(!JSON.stringify(pack).includes('base64'));assert.equal(pack.analysis.cues[0].start,0);
 console.log('PASS audio review: script differences only hint; real cue times; merged audition cuts; manual boundaries; project/script/audio guards; import proposes without selection.');
}finally{await rm(dir,{recursive:true,force:true});}
