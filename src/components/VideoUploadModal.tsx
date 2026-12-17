import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {X, Upload} from 'lucide-react';
import type {AlertItem, CameraItem, VideoClipItem} from '../data/mockData';
import {analyzeVideo, type VideoResult} from '../lib/stgNF';

interface Props {
  open: boolean;
  cameras: CameraItem[];
  existingAlertsCount: number;
  onClose: () => void;
  onAnalysisComplete: (alert: AlertItem, clip: VideoClipItem) => void;
}

export function VideoUploadModal({open,onClose}: Props) {
  const [file,setFile] = useState<File|null>(null);
  const [result,setResult] = useState<VideoResult|null>(null);
  const [preview,setPreview] = useState<string|null>(null);
  const player = useRef<HTMLVideoElement|null>(null);
  useEffect(()=>{if(!file){setPreview(null);return;} const url=URL.createObjectURL(file);setPreview(url);return ()=>URL.revokeObjectURL(url);},[file]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const request = useRef<AbortController|null>(null);
  useEffect(() => {
    if (!open) {request.current?.abort(); setFile(null); setResult(null); setError(''); setBusy(false);}
    return () => request.current?.abort();
  },[open]);
  if (!open) return null;
  const run = async () => {
    if (!file) return;
    if (file.size > 100*1024*1024) {setError('Видео 100 MB-аас их байна. Хувааж оруулна уу.'); return;}
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setError(''); setResult(null);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
      const value = await analyzeVideo(file,ext,controller.signal);
      if (!controller.signal.aborted) setResult(value);
    } catch(e) {if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));}
    finally {if (!controller.signal.aborted) setBusy(false);}
  };
  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="STG-NF video">
      <div className="bg-white dark:bg-[#161616] dark:text-[#efece6] rounded-2xl p-6 w-full max-w-2xl max-h-[90vh] overflow-auto space-y-4">
        <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">STG-NF · Видео шинжилгээ</h2><button onClick={onClose} aria-label="Close"><X/></button></div>
        <p className="text-sm">MP4, MOV, AVI, MKV, WebM видео сонгоно уу (15 FPS-аас дээш, 2–120 секунд, 100 MB хүртэл). YOLO Pose үе мөчийг гаргаж, Dec04_1858 STG-NF хэвийн бус хөдөлгөөнийг үнэлнэ.</p>
        <input type="file" accept=".mp4,.mov,.avi,.mkv,.webm,video/*" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setResult(null);setError('');}} className="block text-sm w-full"/>
        {preview && <video ref={player} src={preview} controls playsInline className="w-full max-h-64 rounded-lg bg-black"/>}
        <button disabled={!file||busy} onClick={()=>void run()} className="rounded-lg bg-[#237a4b] text-white px-4 py-2 disabled:opacity-50 inline-flex items-center gap-2"><Upload size={16}/>{busy?'Pose extraction + STG-NF ажиллаж байна…':'Model-оор шинжлэх'}</button>
        {error && <p role="alert" className="text-red-500 text-sm">{error}</p>}
        {result && <div className="space-y-3 text-sm border border-gray-500/30 rounded-xl p-4">
          <div>Model: <b>{result.model_source}</b></div>
          <div className="text-2xl font-semibold">Peak NLL: {result.peak.nll.toFixed(6)}</div>
          <div>Track: {result.peak.person_id} · {result.peak.start_sec.toFixed(2)}–{result.peak.end_sec.toFixed(2)} секунд</div>
          <div>Шинжилсэн цонх: {result.windows_analyzed} · Хүчингүй: {result.invalid_windows}</div>
          <p>Pose: {result.pose_source} · {result.pose_frames}/{result.sampled_frames} кадрт ашиглах боломжтой pose гарсан.</p>
          <p>{result.review_threshold === null ? 'NLL босго тохируулаагүй. Хамгийн өндөр оноотой хэсгийг гараар шалгана.' : `Тохируулсан туршилтын босго: ${result.review_threshold}; шалгах цонх: ${result.review_candidates.length}.`}</p>
          <p>NLL нь магадлал биш, хулгайг нотлохгүй. Автомат alert үүсгэхгүй.</p>
          <div className="max-h-52 overflow-auto"><table className="w-full text-left"><thead><tr><th>Track</th><th>Time (s)</th><th>NLL</th><th>Төлөв</th></tr></thead><tbody>{result.windows.map(w=><tr key={`${w.person_id}:${w.start_frame}`}><td>{w.person_id}</td><td><button className="underline" onClick={()=>{if(player.current) player.current.currentTime=w.start_sec;}}>{w.start_sec.toFixed(2)}–{w.end_sec.toFixed(2)}</button></td><td>{w.nll.toFixed(6)}</td><td>{result.review_threshold !== null && w.nll >= result.review_threshold ? "Шалгах" : "—"}</td></tr>)}</tbody></table></div>
          <button className="underline" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='stg-nf-result.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Үр дүн JSON татах</button>
        </div>}
      </div>
    </div>,document.body);
}
