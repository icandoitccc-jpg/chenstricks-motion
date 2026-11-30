import {parseRoughAnalysis,roughIntervals,type RoughAnalysis,type RoughCandidate} from './rough-cut';
const norm=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const grams=(s:string)=>new Set(Array.from({length:Math.max(0,s.length-1)},(_,i)=>s.slice(i,i+2)));
/** Review hints only. No timestamp is inferred for text absent from the recording. */
export function scriptDifferences(script:string,a:RoughAnalysis){
 const full=norm(script),parts=script.split(/[。！？!?\n]+/).map(s=>s.trim()).filter(s=>norm(s).length>=6);
 if(!full||full.length>40000)return [];
 const expected=parts.map(text=>({text,n: norm(text),g:grams(norm(text))}));
 return a.cues.flatMap((cue,i)=>{const n=norm(cue.text);if(n.length<6||full.includes(n))return [];const g=grams(n);let best=0,text='';
  for(const p of expected){let shared=0;for(const v of g)if(p.g.has(v))shared++;const score=2*shared/Math.max(1,g.size+p.g.size);if(score>best){best=score;text=p.text;}}
  return [{id:'difference-'+i,start:cue.start,end:cue.end,spoken:cue.text,expected:best>=.35?text:'未找到可靠对应，请对照终稿试听',reason:best>=.35?'转写与终稿可能有差异，也可能是识别或分句误差':'可能为新增内容、改口或识别误差'}];
 });
}
export function addReviewCandidate(a:RoughAnalysis,c:RoughCandidate):RoughAnalysis{
 const next=parseRoughAnalysis({...a,candidates:[...a.candidates,c].sort((x,y)=>x.start-y.start)});return next;
}
export function auditionSpans(a:RoughAnalysis,selected:string[],start:number,end:number,after:boolean):[number,number][]{
 if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>a.duration)throw new Error('试听时间无效。');
 const cuts=after?roughIntervals(a,selected):[];const spans:[number,number][]=[];let cursor=start;
 for(const [x,y] of cuts){if(y<=cursor||x>=end)continue;if(x>cursor)spans.push([cursor,Math.min(x,end)]);cursor=Math.max(cursor,y);if(cursor>=end)break;}
 if(cursor<end)spans.push([cursor,end]);return spans;
}
export interface ReviewContext {projectId:string;audioRevision:number;scriptRevision:number;scriptText:string}
export function reviewPackage(context:ReviewContext,analysis:RoughAnalysis,selectedIds:string[]){roughIntervals(analysis,selectedIds);return {version:1,type:'motion-audio-review',...context,analysis,proposedDeleteIds:[...selectedIds]};}
/** Imported edits are proposals, never automatically selected or adopted. */
export function importReviewPackage(raw:string,context:ReviewContext,audioSha256:string,duration:number){
 if(raw.length>8*1024*1024)throw new Error('审校文件过大。');const d=JSON.parse(raw);
 if(d.version!==1||d.type!=='motion-audio-review'||d.projectId!==context.projectId||d.audioRevision!==context.audioRevision||d.scriptRevision!==context.scriptRevision||d.scriptText!==context.scriptText)throw new Error('审校建议属于其他项目、录音或终稿版本。');
 const analysis=parseRoughAnalysis(d.analysis);if(analysis.audioSha256!==audioSha256||Math.abs(analysis.duration-duration)>.1)throw new Error('审校建议与当前原录音不一致。');
 if(!Array.isArray(d.proposedDeleteIds))throw new Error('审校建议缺少待删除编号。');roughIntervals(analysis,d.proposedDeleteIds);
 return {analysis,proposedIds:d.proposedDeleteIds as string[]};
}
