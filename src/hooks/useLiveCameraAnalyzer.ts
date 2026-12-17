import {useEffect, useState} from 'react';
import type { AlertItem, RiskLevel, VideoClipItem } from '../data/mockData';
import {analyzeVideo} from '../lib/stgNF';
interface Options {
  phoneLiveConnected: boolean;
  phoneDeviceName: string;
  phoneLiveStream: MediaStream | null;
  phoneLiveFrameUrl: string | null;
  onAnomalyDetected: (alert: AlertItem, clip: VideoClipItem) => void;
  onAppendClipFrame?: (clipId: string, frameUrl: string) => void;
}

// Each recording is independent. No fabricated score, no overlapping requests,
// no microphone recording, and no claim of continuous real-time coverage.
export function useLiveCameraAnalyzer({phoneLiveConnected,phoneLiveStream}: Options) {
  const [aiEnabled, setAiEnabled] = useState(false);
  const [threshold, setThreshold] = useState(0.72); // unused legacy UI state
  const [liveScore,setLiveScore] = useState<number|null>(null);
  const [liveStatus,setLiveStatus] = useState('Шинжилгээ идэвхгүй');
  useEffect(()=>{
    setLiveScore(null);
    if (!aiEnabled || !phoneLiveConnected) {setLiveStatus('Шинжилгээ идэвхгүй'); return;}
    if (!phoneLiveStream?.getVideoTracks().length) {setLiveStatus('WebRTC видео stream шаардлагатай (зураг preview хангалтгүй)'); return;}
    if (typeof MediaRecorder === 'undefined') {setLiveStatus('Энэ browser MediaRecorder дэмжихгүй');return;}
    const mime = ['video/webm;codecs=vp8','video/webm','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m));
    if (!mime) {setLiveStatus('WebM/MP4 recording дэмжихгүй');return;}
    const videoOnly = new MediaStream(phoneLiveStream.getVideoTracks());
    const controller = new AbortController();
    let recorder: MediaRecorder|null = null;
    let timer: ReturnType<typeof setTimeout>|undefined;
    const capture = () => new Promise<Blob>((resolve,reject)=>{
      const chunks: Blob[]=[];
      try {
        const r = new MediaRecorder(videoOnly,{mimeType:mime,videoBitsPerSecond:1800000}); recorder=r;
        r.ondataavailable = e=>{if(e.data.size) chunks.push(e.data);};
        r.onerror = ()=>{clearTimeout(timer); reject(new Error('Камер бичихэд алдаа гарлаа'));};
        r.onstop = ()=>{clearTimeout(timer);resolve(new Blob(chunks,{type:r.mimeType}));};
        r.start(); timer=setTimeout(()=>{if(r.state!=='inactive') r.stop();},4000);
      } catch(e){reject(e);}
    });
    const loop = async()=>{
      while(!controller.signal.aborted){
        try{
          setLiveStatus('4 секундийн видео цуглуулж байна…');
          const clip=await capture();
          if(controller.signal.aborted) break;
          setLiveStatus('Pose + STG-NF шинжилж байна…');
          const result=await analyzeVideo(clip,mime.startsWith('video/mp4')?'mp4':'webm',controller.signal);
          if(controller.signal.aborted) break;
          setLiveScore(result.peak.nll);
          setLiveStatus(result.review_threshold===null?'Сүүлийн хэсгийн Peak NLL — босго тохируулаагүй':`Сүүлийн хэсэг: шалгах цонх ${result.review_candidates.length}`);
          // Show completed result briefly before starting another independent clip.
          await new Promise<void>(resolve=>setTimeout(resolve,800));
        }catch(e){
          if(controller.signal.aborted) break;
          setLiveScore(null);
          setLiveStatus(e instanceof Error?e.message:String(e));
          await new Promise<void>(resolve=>setTimeout(resolve,2500));
        }
      }
    };
    void loop();
    return ()=>{controller.abort();clearTimeout(timer);if(recorder && recorder.state!=='inactive') recorder.stop();};
  },[aiEnabled,phoneLiveConnected,phoneLiveStream]);
  return {aiEnabled,setAiEnabled,threshold,setThreshold,liveScore,liveStatus,liveRisk:null as RiskLevel|null};
}
