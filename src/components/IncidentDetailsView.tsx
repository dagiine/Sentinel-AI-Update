import React from 'react';
import { Upload } from 'lucide-react';
import { ALERT_DISCLAIMER, AlertItem, ReviewStatus, VideoClipItem } from '../data/mockData';
import { RiskBadge, StatusBadge } from './Badges';
import { ReviewSection } from './ReviewSection';
import { VideoClipPlayer } from './VideoClipPlayer';

interface IncidentDetailsViewProps {
  activeAlert: AlertItem | undefined;
  sortedAlerts: AlertItem[];
  videoClips: Record<string, VideoClipItem>;
  scrubSec: number;
  isPlayingEvidence: boolean;
  onSelectAlert: (alertId: string) => void;
  onTogglePlay: () => void;
  onResetPlay: () => void;
  onScrubChange: (sec: number) => void;
  onSaveReview: (
    alertId: string,
    status: ReviewStatus,
    notes: string
  ) => Promise<{ ok: boolean; msg: string }>;
  onOpenIncident: (alertId: string, camId?: string) => void;
  onBackToAlerts: () => void;
  onBackToMonitoring: () => void;
  onOpenUpload: () => void;
}

export const IncidentDetailsView: React.FC<IncidentDetailsViewProps> = ({
  activeAlert,
  sortedAlerts,
  videoClips,
  scrubSec,
  isPlayingEvidence,
  onSelectAlert,
  onTogglePlay,
  onResetPlay,
  onScrubChange,
  onSaveReview,
  onOpenIncident,
  onBackToAlerts,
  onBackToMonitoring,
  onOpenUpload,
}) => {
  if (!activeAlert) {
    return (
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8">
        <div className="rounded-[24px] border border-dashed border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-10 text-center space-y-4">
          <div className="text-lg font-medium text-[#161616] dark:text-[#efece6]">
            Одоогоор шалгах үйл явдал алга байна
          </div>
          <p className="text-xs text-[#65635e] dark:text-[#8e8c87] max-w-[44ch] mx-auto">
            Шинэ видео бичлэг байршуулж PoseLift загвараар шалгах эсвэл хяналтын хэсэг рүү буцна уу.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenUpload}
              className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Бичлэг шалгах</span>
            </button>
            <button
              type="button"
              onClick={onBackToMonitoring}
              className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-4 py-2 text-xs font-semibold text-[#161616] dark:text-[#efece6] cursor-pointer"
            >
              Хяналт руу буцах
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentIdx = sortedAlerts.findIndex((a) => a.alert_id === activeAlert.alert_id);

  return (
    <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8 space-y-5">
      <div className="flex flex-wrap justify-between items-end gap-2 pb-4 border-b border-[#d7d3ca] dark:border-[#262523]">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#65635e] dark:text-[#8e8c87]">
            Үйл явдлын шинжилгээ
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-medium tracking-[-0.04em] text-[#161616] dark:text-[#efece6]">
            Үйл явдлын түүх ба бичлэг шалгалт
          </h1>
        </div>
        <button
          type="button"
          onClick={onBackToAlerts}
          className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] hover:border-[#8e8c87] px-4 py-2 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
        >
          ← Анхааруулга руу буцах
        </button>
      </div>

      <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-3 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
        <button
          type="button"
          disabled={currentIdx <= 0}
          onClick={() => currentIdx > 0 && onSelectAlert(sortedAlerts[currentIdx - 1].alert_id)}
          className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-4 py-2 disabled:opacity-40 text-xs font-semibold text-[#161616] dark:text-[#efece6] whitespace-nowrap cursor-pointer"
        >
          ← Өмнөх
        </button>
        <select
          value={activeAlert.alert_id}
          onChange={(e) => onSelectAlert(e.target.value)}
          className="flex-1 px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
        >
          {sortedAlerts.map((a) => (
            <option key={a.alert_id} value={a.alert_id}>
              {a.alert_id} — {a.timestamp} · {a.camera_name || a.camera_id} ({a.review_status})
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={currentIdx >= sortedAlerts.length - 1}
          onClick={() =>
            currentIdx < sortedAlerts.length - 1 &&
            onSelectAlert(sortedAlerts[currentIdx + 1].alert_id)
          }
          className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-4 py-2 disabled:opacity-40 text-xs font-semibold text-[#161616] dark:text-[#efece6] whitespace-nowrap cursor-pointer"
        >
          Дараах →
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-4">
          <VideoClipPlayer
            alert={activeAlert}
            videoClip={videoClips[activeAlert.video_clip_id]}
            scrubSec={scrubSec}
            playing={isPlayingEvidence}
            onTogglePlay={onTogglePlay}
            onReset={onResetPlay}
            onScrubChange={onScrubChange}
          />

          <ReviewSection
            alert={activeAlert}
            defaultExpanded
            showHistory
            onSaveReview={onSaveReview}
            onAfterSave={onBackToAlerts}
          />
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-[#e7e4de] dark:border-[#262523]">
              <span className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                Үйл явдлын мэдээлэл
              </span>
              <div className="flex gap-3">
                <RiskBadge risk={activeAlert.risk_level} />
                <StatusBadge status={activeAlert.review_status} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <span className="text-[#65635e] dark:text-[#8e8c87]">ID:</span>{' '}
                <strong className="font-mono-tabular text-[#161616] dark:text-[#efece6]">
                  {activeAlert.alert_id}
                </strong>
              </div>
              <div>
                <span className="text-[#65635e] dark:text-[#8e8c87]">Камер:</span>{' '}
                <strong className="text-[#161616] dark:text-[#efece6]">
                  {activeAlert.camera_name ||
                    `${activeAlert.camera_id} — ${activeAlert.camera_location}`}
                </strong>
              </div>
              <div>
                <span className="text-[#65635e] dark:text-[#8e8c87]">Илэрсэн цаг:</span>{' '}
                <strong className="font-mono-tabular text-[#161616] dark:text-[#efece6]">
                  {activeAlert.timestamp}
                </strong>
              </div>
              <div>
                <span className="text-[#65635e] dark:text-[#8e8c87]">AI үнэлгээ:</span>{' '}
                <strong className="font-mono-tabular text-[#ba3d2c] dark:text-[#ed5145]">
                  {Math.round(activeAlert.ml_score * 100)}%
                </strong>
              </div>
            </div>
            <div className="pt-2.5 border-t border-[#e7e4de] dark:border-[#262523] text-xs space-y-1.5 text-[#5e5c57] dark:text-[#bfbcb7]">
              <div>
                <strong className="text-[#161616] dark:text-[#efece6]">Товч тайлбар:</strong>{' '}
                {activeAlert.movement_summary}
              </div>
              <div>
                <strong className="text-[#161616] dark:text-[#efece6]">Биеийн чиглэл:</strong>{' '}
                {activeAlert.movement_features.body_orientation_changes}
              </div>
              <div>
                <strong className="text-[#161616] dark:text-[#efece6]">Гарын байрлал:</strong>{' '}
                {activeAlert.movement_features.hand_position_changes}
              </div>
              <div>
                <strong className="text-[#161616] dark:text-[#efece6]">Хугацаа:</strong>{' '}
                {activeAlert.movement_features.movement_duration}
              </div>
            </div>
            <div className="text-[11px] text-[#65635e] dark:text-[#8e8c87] bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[12px] px-3 py-2">
              {ALERT_DISCLAIMER}
            </div>
          </div>

          <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 space-y-2.5">
            <div className="text-sm font-semibold text-[#161616] dark:text-[#efece6] pb-2 border-b border-[#e7e4de] dark:border-[#262523]">
              AI тайлбар ба бичлэгийн цагийн дараалал
            </div>
            <p className="text-xs text-[#5e5c57] dark:text-[#bfbcb7] leading-relaxed">
              {activeAlert.genai_explanation}
            </p>
            <div className="pt-2.5 border-t border-[#e7e4de] dark:border-[#262523] space-y-1.5 text-xs text-[#5e5c57] dark:text-[#bfbcb7]">
              <div>
                <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                  -5.0с – 0.0с:
                </span>{' '}
                Үйл явдлын өмнөх хэсэг
              </div>
              <div>
                <span className="font-mono-tabular font-semibold text-[#ba3d2c] dark:text-[#ed5145]">
                  0.0с – 3.0с:
                </span>{' '}
                Хөдөлгөөний хэв маяг илэрсэн хэсэг
              </div>
              <div>
                <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                  3.0с – +5.0с:
                </span>{' '}
                Үйл явдлын дараах хэсэг
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-[#d7d3ca] dark:border-[#262523]">
        <div className="flex justify-between items-baseline mb-3">
          <span className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
            Өмнөх сэжигтэй үйл явдлууд
          </span>
          <span className="text-xs text-[#65635e] dark:text-[#8e8c87]">
            Аль ч тохиолдлыг дарж бичлэг рүү шилжинэ
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {sortedAlerts.slice(0, 6).map((hist) => {
            const clip = videoClips[hist.video_clip_id];
            const clipBadge =
              clip?.live_frames?.length
                ? 'Утасны бичлэг'
                : clip?.source_type === 'cctv_clip'
                  ? 'CCTV бичлэг'
                  : clip?.source_type === 'demo_clip'
                    ? 'Demo бичлэг'
                    : 'Бичлэггүй';
            const camName = hist.camera_name || `${hist.camera_id} — ${hist.camera_location}`;
            return (
              <div
                key={hist.alert_id}
                className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-center text-xs text-[#65635e] dark:text-[#8e8c87] mb-2">
                    <span>{clipBadge}</span>
                    <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                      AI {Math.round(hist.ml_score * 100)}%
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                    {camName}
                  </div>
                  <div className="font-mono-tabular text-xs text-[#65635e] dark:text-[#8e8c87] mt-1">
                    {hist.alert_id} · {hist.timestamp}
                  </div>
                  <div className="mt-2">
                    <StatusBadge status={hist.review_status} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenIncident(hist.alert_id, hist.camera_id)}
                  className="w-full mt-3 py-2 px-3 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
                >
                  Бичлэг үзэх
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
