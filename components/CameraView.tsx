
import React, { useRef, useEffect, useState } from 'react';

interface CameraViewProps {
  isActive: boolean;
  onFrame: (canvas: HTMLCanvasElement, stats: { brightness: number, resolution: string }) => void;
}

const CameraView: React.FC<CameraViewProps> = ({ isActive, onFrame }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    async function startCamera() {
      if (!isActive) return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false 
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          // Wait for metadata to ensure videoWidth/Height are populated
          videoRef.current.onloadedmetadata = () => {
            videoRef.current?.play();
            setIsReady(true);
          };
        }
      } catch (err) {
        console.error("Camera access error:", err);
        setIsReady(false);
      }
    }

    function stopCamera() {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setIsReady(false);
    }

    if (isActive) {
      startCamera();
    } else {
      stopCamera();
    }

    return () => stopCamera();
  }, [isActive]);

  // Frame capture loop with validation
  useEffect(() => {
    if (!isActive || !isReady) return;

    const captureInterval = setInterval(() => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          // Sync dimensions
          if (canvas.width !== 320) canvas.width = 320;
          if (canvas.height !== 240) canvas.height = 240;

          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          
          // Simple brightness check to detect black frames
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const data = imageData.data;
          let total = 0;
          // Sample every 50th pixel for performance
          for (let i = 0; i < data.length; i += 200) {
            total += (data[i] + data[i+1] + data[i+2]) / 3;
          }
          const avgBrightness = total / (data.length / 200);
          const resolution = `${video.videoWidth}x${video.videoHeight}`;

          onFrame(canvas, { brightness: avgBrightness, resolution });
        }
      }
    }, 1000);

    return () => clearInterval(captureInterval);
  }, [isActive, isReady, onFrame]);

  return (
    <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-slate-900 border-4 border-slate-800 shadow-2xl">
      {isActive ? (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover scale-x-[-1] transition-opacity duration-500 ${isReady ? 'opacity-100' : 'opacity-0'}`}
          />
          {!isReady && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80">
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Initializing Feed...</p>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 text-slate-500 gap-4">
          <div className="w-16 h-16 rounded-full bg-slate-800 flex items-center justify-center border border-slate-700">
            <svg className="w-8 h-8 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              <line x1="3" y1="3" x2="21" y2="21" stroke="currentColor" strokeWidth="2" />
            </svg>
          </div>
          <p className="text-xs font-bold uppercase tracking-widest text-slate-600">Camera Disconnected</p>
        </div>
      )}
      
      <canvas ref={canvasRef} width={320} height={240} className="hidden" />
      
      {isActive && isReady && (
        <div className="absolute top-4 right-4 flex items-center gap-2 bg-slate-900/60 backdrop-blur-md px-3 py-1.5 rounded-full border border-slate-600/50">
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[10px] font-bold text-slate-200 uppercase tracking-widest">Live Feed</span>
        </div>
      )}
    </div>
  );
};

export default CameraView;
