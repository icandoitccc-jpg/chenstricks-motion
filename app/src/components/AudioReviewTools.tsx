import {useMemo,useState,useRef,useEffect} from 'react';
import {type Project,formatTime,uid} from '../lib/project';
import {type RoughState,type RoughCandidate,audioHash} from '../lib/rough-cut';
import {scriptDifferences,reviewPackage,importReviewPackage,addReviewCandidate} from '../lib/audio-review';
import {saveBlob} from '../lib/github';
export function AudioReviewTools({project,state,source,busy,onChange,onListen,onMessage}:{project:Project;state:RoughState;source?:Blob;busy:boolean;onChange:(s:RoughState)=>void;onListen:(start:number,end:number,after:boolean)=>void;onMessage:(s:string)=>void}){
 const [start,setStart]=useState('0'),[end,setEnd]=useState('1'),[kind,setKind]=useState<'breath'|'mistake'|'retake'|'manual'>('breath'),[reason,setReason]=useState(''),[proposals,setProposals]=useState<string[]>([]);
 const context={projectId:project.id,audioRevision:project.audioRevision,scriptRevision:project.scriptRevision??0,scriptText:project.scriptText??project.sentences.map(s=>s.text).join('\n')};
 const live=useRef({id:project.id,audio:project.audioAssetId,revision:project.audioRevision,script:context.scriptText});live.current={id:project.id,audio:project.audioAssetId,revision:project.audioRevision,script:context.scriptText};const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const differences=useMemo(()=>scriptDifferences(context.scriptText,state.analysis),[context.scriptText,state.analysis]);
 const safe=(f:()=>void)=>{try{f();}catch(e){onMessage((e as Error).message);}};
 const add=()=>safe(()=>{const c:RoughCandidate={id:uid('review'),kind:'retake',...(kind==='retake'?{}:{reviewKind:kind}),start:Number(start),end:Number(end),reason:reason.trim()||'手动标记，待试听确认'};
  if(!start.trim()||!end.trim()||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<0||c.end<=c.start||c.end>state.analysis.duration)throw new Error('请填写原录音内有效的开始和结束秒数。');
  onChange({...state,analysis:addReviewCandidate(state.analysis,c)});onMessage('已加入待审列表，尚未选择删除。');});
 const read=async(file?:File)=>{if(!file)return;try{if(!source)throw new Error('原录音未连接。');if(file.size>8*1024*1024)throw new Error('审校文件超过8MB。');const result=importReviewPackage(await file.text(),context,await audioHash(source),state.analysis.duration);
  if(!mounted.current||live.current.id!==project.id||live.current.audio!==project.audioAssetId||live.current.revision!==project.audioRevision||live.current.script!==context.scriptText)throw new Error('项目、终稿或录音已切换，建议没有写入。');
  onChange({...state,analysis:result.analysis,selectedIds:[],draftAssetId:undefined,draftSelection:undefined,resultAnalysis:undefined});setProposals(result.proposedIds);onMessage('审校建议已导入，所有删除均未勾选，请试听确认。');
 }catch(e){onMessage((e as Error).message);}};
 return <div className="audio-review-tools">
  <h4>补充审校与剪前／剪后试听</h4><p>时间使用原录音的秒数。换气、清嗓或读错未被识别时，可手动标记；添加标记不会自动删除。</p>
  <div className="review-range"><label>标记开始（秒）<input aria-label="标记开始（秒）" type="number" min="0" max={state.analysis.duration} step="0.01" value={start} onChange={e=>setStart(e.target.value)}/></label><label>标记结束（秒）<input aria-label="标记结束（秒）" type="number" min="0" max={state.analysis.duration} step="0.01" value={end} onChange={e=>setEnd(e.target.value)}/></label><label>问题类型<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="breath">换气／清嗓</option><option value="mistake">错读／改口</option><option value="retake">重复朗读</option><option value="manual">其他</option></select></label></div>
  <label>标记说明<input value={reason} onChange={e=>setReason(e.target.value)} placeholder="例如：第一次说错，后面重新读了"/></label>
  <div className="studio-actions"><button disabled={busy} onClick={add}>加入待审片段</button><button disabled={busy||!source} onClick={()=>safe(()=>onListen(Number(start),Number(end),false))}>试听标记原音</button><button disabled={busy||!source} onClick={()=>safe(()=>onListen(Number(start),Number(end),true))}>试听标记剪后</button></div>
  <p>剪后试听在本机跳过已勾选区间，仅用于判断衔接；正式导出的声音仍需试听。</p>
  <details className="script-differences"><summary>对照终稿检查转写（{differences.length}处待核对）</summary><p>这里只提示差异，不判定错读或自动删除。未朗读的标题、漏读整段和识别错误仍需核对；没有提示也不代表全部正确。</p>{!state.analysis.cues.length&&<p>尚无真实转写；可以先手动审校，或使用云端识别后核对。</p>}{differences.map(d=><article key={d.id}><strong>{formatTime(d.start)}—{formatTime(d.end)}</strong><p>转写：{d.spoken}</p><p>终稿参考：{d.expected}</p><small>{d.reason}</small><div className="studio-actions"><button disabled={!source||busy} onClick={()=>onListen(d.start,d.end,false)}>试听差异原音</button><button disabled={busy} onClick={()=>{setStart(d.start.toFixed(2));setEnd(d.end.toFixed(2));setKind('mistake');setReason(d.reason);onMessage('已填入时间，请试听并调整边界后再添加。');}}>填入标记时间</button></div></article>)}</details>
  <details><summary>交给剪辑助手审校</summary><p>导出终稿、实际转写、音频指纹和候选时间，不包含录音文件。助手还需要单独取得原音频。导入建议不会自动勾选删除，也不会替换当前录音。</p><div className="studio-actions"><button disabled={busy} onClick={()=>safe(()=>saveBlob(new Blob([JSON.stringify(reviewPackage(context,state.analysis,state.selectedIds),null,2)],{type:'application/json'}),'motion-audio-review.json'))}>下载录音审校文件</button><label className="review-import">导入审校建议<input aria-label="导入审校建议" type="file" accept=".json" disabled={busy} onChange={e=>{void read(e.target.files?.[0]);e.target.value='';}}/></label></div>{proposals.length>0&&<p>助手建议核对删除的编号：{proposals.join('、')}。请在下方逐项试听、勾选。</p>}</details>
 </div>;
}
