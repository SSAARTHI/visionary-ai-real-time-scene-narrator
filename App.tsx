
import React, { useState, useCallback, useRef, useEffect } from 'react';
import CameraView from './components/CameraView';
import HistoryLog from './components/HistoryLog';
import { GeminiService } from './services/geminiService';
import { detectChanges } from './services/changeDetection';
import { AudioQueue } from './services/audioService';
import { SceneDescription, AnalysisState, AppSettings, SceneAnalysis, Diagnostics } from './types';

const INTERVAL_MS = 5000;
const QUOTA_RETRY_MS = 30000; // Retry Gemini after 30 seconds if quota hit

const App: React.FC = () => {
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [descriptions, setDescriptions] = useState<SceneDescription[]>([]);
  const [analysisState, setAnalysisState] = useState<AnalysisState>({
    isAnalyzing: false,
    isQuotaExceeded: false,
    lastAnalysisTime: 0,
    error: null,
  });
  const [settings, setSettings] = useState<AppSettings & { volume: number }>({
    isMuted: false, 
    sensitivity: 0.12,
    volume: 0.8
  });
  const [diagnostics, setDiagnostics] = useState<Diagnostics>({
    cameraActive: false,
    frameCaptured: false,
    frameBrightness: 'UNKNOWN',
    lastCaptureTime: 0,
    resolution: '0x0',
    latencyMs: 0,
    droppedFrames: 0
  });
  const [sessionSeconds, setSessionSeconds] = useState(0);

  const geminiServiceRef = useRef<GeminiService>(new GeminiService());
  const audioQueueRef = useRef<AudioQueue>(new AudioQueue());
  const lastFrameDataRef = useRef<ImageData | null>(null);
  const isAnalyzingRef = useRef<boolean>(false);
  const lastDescriptionTextRef = useRef<string>("");
  const lastSuccessfulAnalysisRef = useRef<SceneAnalysis | null>(null);
  const quotaTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    let timer: any;
    if (isCameraActive) {
      timer = setInterval(() => {
        setSessionSeconds(s => s + 1);
      }, 1000);
    } else {
      setSessionSeconds(0);
    }
    return () => clearInterval(timer);
  }, [isCameraActive]);

  // Update volume when settings change
  useEffect(() => {
    audioQueueRef.current.setVolume(settings.isMuted ? 0 : settings.volume);
  }, [settings.volume, settings.isMuted]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const speakFallback = useCallback((text: string) => {
    if (settings.isMuted) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.volume = settings.volume;
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  }, [settings.isMuted, settings.volume]);

  const generateFallbackAnalysis = useCallback((changeScore: number): SceneDescription => {
    const last = lastSuccessfulAnalysisRef.current;
    let text = "";
    
    if (changeScore > settings.sensitivity) {
      if (last?.isPersonVisible) {
        text = "Movement detected; the person is shifting position.";
      } else {
        text = "Activity detected in the room; environment is changing.";
      }
    } else {
      if (last?.isPersonVisible) {
        text = "The person remains centered and stationary.";
      } else {
        text = "The environment remains still; no activity detected.";
      }
    }

    return {
      id: "fallback-" + Math.random().toString(36).substring(7),
      timestamp: Date.now(),
      text,
      trigger: 'fallback',
      analysis: last || undefined
    };
  }, [settings.sensitivity]);

  const performAnalysis = useCallback(async (base64Image: string, trigger: 'change' | 'interval', changeScore: number) => {
    if (isAnalyzingRef.current || !isCameraActive) return;
    
    // If quota is already exceeded, we might want to skip Gemini entirely or retry
    // The prompt says "Periodically retry Gemini in the background", so we'll try it
    // but if it fails we immediately fallback.

    const startTime = Date.now();
    isAnalyzingRef.current = true;
    setAnalysisState(prev => ({ ...prev, isAnalyzing: true, error: null }));

    try {
      const analysis: SceneAnalysis = await geminiServiceRef.current.describeScene(
        base64Image, 
        lastDescriptionTextRef.current
      );
      
      const text = analysis.finalDescription;
      const endTime = Date.now();
      const latency = endTime - startTime;
      
      setDiagnostics(prev => ({ ...prev, latencyMs: latency }));

      // Success! Clear quota flag
      setAnalysisState(prev => ({ ...prev, isQuotaExceeded: false }));
      lastSuccessfulAnalysisRef.current = analysis;

      if (text.toLowerCase().includes("black screen") && diagnostics.frameBrightness === 'OK') {
        isAnalyzingRef.current = false;
        setAnalysisState(prev => ({ ...prev, isAnalyzing: false, lastAnalysisTime: Date.now() }));
        return;
      }

      const newEntry: SceneDescription = {
        id: Math.random().toString(36).substring(7),
        timestamp: Date.now(),
        text,
        trigger,
        analysis,
      };
      
      setDescriptions(prev => [newEntry, ...prev].slice(0, 50));
      lastDescriptionTextRef.current = text;

      setAnalysisState({
        isAnalyzing: false,
        isQuotaExceeded: false,
        lastAnalysisTime: Date.now(),
        error: null,
      });

      // Handle narration
      if (!settings.isMuted) {
        try {
          const audioBase64 = await geminiServiceRef.current.narrateText(text);
          if (!settings.isMuted) {
            audioQueueRef.current.play(audioBase64);
          }
        } catch (ttsErr) {
          console.warn("Gemini TTS failed, using browser speech synthesis:", ttsErr);
          speakFallback(text);
        }
      }

    } catch (err: any) {
      const isQuotaError = err.message?.includes("429") || err.message?.toLowerCase().includes("quota") || err.message?.toLowerCase().includes("rate limit");
      
      if (isQuotaError) {
        console.warn("Gemini Quota Exceeded. Switching to FALLBACK mode.");
        setAnalysisState(prev => ({ 
          ...prev, 
          isAnalyzing: false, 
          isQuotaExceeded: true,
          lastAnalysisTime: Date.now(),
          error: "API Quota Exceeded. Running in Fallback Mode."
        }));

        // Trigger fallback description
        const fallbackEntry = generateFallbackAnalysis(changeScore);
        setDescriptions(prev => [fallbackEntry, ...prev].slice(0, 50));
        speakFallback(fallbackEntry.text);
      } else {
        console.error("Analysis Error:", err);
        setAnalysisState(prev => ({ ...prev, isAnalyzing: false, error: err.message }));
      }
    } finally {
      isAnalyzingRef.current = false;
    }
  }, [settings.isMuted, isCameraActive, diagnostics.frameBrightness, generateFallbackAnalysis, speakFallback]);

  const handleFrame = useCallback((canvas: HTMLCanvasElement, stats: { brightness: number, resolution: string }) => {
    if (!isCameraActive) return;

    const isFrameValid = stats.brightness > 10;
    
    setDiagnostics(prev => ({
      ...prev,
      cameraActive: isCameraActive,
      frameCaptured: true,
      frameBrightness: isFrameValid ? 'OK' : 'BLACK',
      lastCaptureTime: Date.now(),
      resolution: stats.resolution
    }));

    if (!isFrameValid) {
      setDiagnostics(prev => ({ ...prev, droppedFrames: prev.droppedFrames + 1 }));
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const currentFrameData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const now = Date.now();
    const timeSinceLast = now - analysisState.lastAnalysisTime;

    let triggerAnalysis = false;
    let triggerType: 'change' | 'interval' = 'interval';
    let changeScore = 0;

    if (lastFrameDataRef.current) {
      changeScore = detectChanges(lastFrameDataRef.current, currentFrameData);
      if (changeScore > settings.sensitivity && timeSinceLast > 1500) {
        triggerAnalysis = true;
        triggerType = 'change';
      }
    }

    if (!triggerAnalysis && timeSinceLast >= INTERVAL_MS) {
      triggerAnalysis = true;
      triggerType = 'interval';
    }

    if (triggerAnalysis && !isAnalyzingRef.current) {
      // If we are in quota exceeded mode, we only actually try Gemini every 30 seconds
      // Otherwise we just do a fallback immediately
      const shouldRetryGemini = !analysisState.isQuotaExceeded || (now - analysisState.lastAnalysisTime >= QUOTA_RETRY_MS);

      if (shouldRetryGemini) {
        const base64Image = canvas.toDataURL('image/jpeg', 0.6).split(',')[1];
        performAnalysis(base64Image, triggerType, changeScore);
      } else {
        // Direct Fallback
        const fallbackEntry = generateFallbackAnalysis(changeScore);
        setDescriptions(prev => [fallbackEntry, ...prev].slice(0, 50));
        speakFallback(fallbackEntry.text);
        setAnalysisState(prev => ({ ...prev, lastAnalysisTime: now }));
      }
    }

    lastFrameDataRef.current = currentFrameData;
  }, [analysisState.lastAnalysisTime, analysisState.isQuotaExceeded, performAnalysis, settings.sensitivity, isCameraActive, generateFallbackAnalysis, speakFallback]);

  return (
    <div className="min-h-screen bg-[#0f172a] text-slate-200 flex flex-col font-sans selection:bg-indigo-500/30">
      <header className="px-6 py-4 flex items-center justify-between border-b border-slate-800 bg-slate-900/40 backdrop-blur-xl sticky top-0 z-50">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent">
              Visionary AI
            </h1>
            <p className="text-[10px] text-slate-500 font-mono tracking-widest uppercase">Intelligent Observer</p>
          </div>
        </div>
        
        <div className="flex items-center gap-6">
          {/* QUOTA WARNING */}
          {analysisState.isQuotaExceeded && (
            <div className="hidden md:flex items-center gap-2 px-3 py-1 bg-amber-500/10 border border-amber-500/20 rounded-full animate-pulse">
              <svg className="w-3 h-3 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              <span className="text-[9px] font-bold text-amber-500 uppercase tracking-widest">Fallback Mode (Quota Limit)</span>
            </div>
          )}

          {/* CAMERA CONTROLS */}
          <div className="flex bg-slate-800/50 p-1 rounded-lg border border-slate-700">
            <button 
              onClick={() => setIsCameraActive(true)}
              disabled={isCameraActive}
              className={`px-3 py-1.5 rounded-md text-[10px] font-black transition-all ${isCameraActive ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-400 hover:text-slate-200'}`}
            >
              ENABLE CAM
            </button>
            <button 
              onClick={() => setIsCameraActive(false)}
              disabled={!isCameraActive}
              className={`px-3 py-1.5 rounded-md text-[10px] font-black transition-all ${!isCameraActive ? 'bg-slate-700 text-slate-200 shadow-inner' : 'text-slate-400 hover:text-slate-200'}`}
            >
              CLOSE
            </button>
          </div>

          {/* NARRATION CONTROLS */}
          <div className="flex items-center gap-4 bg-slate-800/40 px-4 py-1.5 rounded-lg border border-slate-700/50">
            <button 
              onClick={() => setSettings(s => ({ ...s, isMuted: !s.isMuted }))}
              className={`flex items-center gap-2 font-black text-[10px] transition-all ${settings.isMuted ? 'text-slate-500' : 'text-indigo-400'}`}
            >
              {settings.isMuted ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" /></svg>
              ) : (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /></svg>
              )}
              {settings.isMuted ? 'MUTED' : 'VOICE ON'}
            </button>
            <div className="h-4 w-px bg-slate-700"></div>
            <div className="flex items-center gap-2">
              <svg className="w-3 h-3 text-slate-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414zm-2.829 2.828a1 1 0 011.415 0A5.983 5.983 0 0115 10a5.983 5.983 0 01-1.757 4.243 1 1 0 01-1.415-1.415A3.984 3.984 0 0013 10a3.984 3.984 0 00-1.172-2.828 1 1 0 010-1.415z" clipRule="evenodd" /></svg>
              <input 
                type="range" min="0" max="1" step="0.05" 
                value={settings.volume} 
                onChange={(e) => setSettings(s => ({ ...s, volume: parseFloat(e.target.value) }))}
                className="w-16 h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
              />
            </div>
          </div>

          <div className="hidden sm:flex flex-col items-end min-w-[70px]">
             <span className="text-[10px] text-slate-500 font-mono uppercase tracking-tighter">Session</span>
             <span className={`text-xs font-mono font-bold tracking-tight ${isCameraActive ? 'text-indigo-400' : 'text-slate-600'}`}>
               {formatTime(sessionSeconds)}
             </span>
          </div>
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 overflow-hidden min-h-0">
        {/* Left Column: Video Feed Panel */}
        <div className="lg:col-span-7 flex flex-col gap-6 overflow-hidden min-h-0">
          <div className="flex-1 relative min-h-0">
            <CameraView isActive={isCameraActive} onFrame={handleFrame} />

            {/* Status Overlay */}
            <div className="absolute bottom-4 left-4 flex gap-2">
              <div className={`px-2 py-1 rounded bg-slate-900/80 backdrop-blur-sm border border-slate-700/50 text-[9px] font-bold uppercase tracking-wider ${isCameraActive ? 'text-emerald-400' : 'text-slate-500'}`}>
                Cam: {isCameraActive ? 'ACTIVE' : 'OFF'}
              </div>
              <div className={`px-2 py-1 rounded bg-slate-900/80 backdrop-blur-sm border border-slate-700/50 text-[9px] font-bold uppercase tracking-wider ${diagnostics.frameBrightness === 'OK' ? 'text-emerald-400' : 'text-amber-500'}`}>
                Sensor: {diagnostics.frameBrightness}
              </div>
            </div>
          </div>

          {/* Quick Stats Panel */}
          <div className="bg-slate-900/40 rounded-2xl border border-slate-800 p-4 shrink-0 grid grid-cols-4 gap-4">
              <div className="space-y-1">
                <p className="text-[9px] text-slate-500 uppercase font-black">Latency</p>
                <p className="text-xs font-mono text-slate-200">{diagnostics.latencyMs > 0 ? `${diagnostics.latencyMs}ms` : '--'}</p>
              </div>
              <div className="space-y-1">
                <p className="text-[9px] text-slate-500 uppercase font-black">Resolution</p>
                <p className="text-xs font-mono text-slate-200">{diagnostics.resolution}</p>
              </div>
              <div className="space-y-1">
                <p className="text-[9px] text-slate-500 uppercase font-black">History</p>
                <p className="text-xs font-mono text-slate-200">{descriptions.length} archived</p>
              </div>
              <div className="space-y-1">
                <p className="text-[9px] text-slate-500 uppercase font-black">Sensitivity</p>
                <div className="flex items-center gap-2">
                  <input 
                    type="range" min="0.01" max="0.25" step="0.01" 
                    value={settings.sensitivity} 
                    onChange={(e) => setSettings(s => ({ ...s, sensitivity: parseFloat(e.target.value) }))}
                    className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                  />
                </div>
              </div>
          </div>
        </div>

        {/* Right Column: Combined Intelligence Log (LIVE + HISTORY) */}
        <div className="lg:col-span-5 flex flex-col h-full overflow-hidden min-h-0">
          <HistoryLog descriptions={descriptions} isAnalyzing={analysisState.isAnalyzing} />
        </div>
      </main>

      <footer className="px-6 py-2 border-t border-slate-800 bg-slate-950 flex items-center justify-between shrink-0">
        <p className="text-[9px] text-slate-600 font-bold uppercase tracking-widest">
          Intelligent Observation System <span className="text-slate-700 ml-2">v2.1.0-FALLBACK-ENGINE</span>
        </p>
        <div className="flex items-center gap-4">
           <div className="flex items-center gap-1.5">
             <span className="text-[9px] text-slate-600 font-bold uppercase tracking-widest">Signal</span>
             <div className="flex gap-0.5 items-end h-2 pb-0.5">
               <div className={`w-0.5 h-[40%] ${isCameraActive ? 'bg-emerald-500' : 'bg-slate-800'}`}></div>
               <div className={`w-0.5 h-[100%] ${isCameraActive ? 'bg-emerald-500' : 'bg-slate-800'}`}></div>
               <div className={`w-0.5 h-[80%] ${isCameraActive ? 'bg-emerald-500' : 'bg-slate-800'}`}></div>
               <div className={`w-0.5 h-[60%] ${isCameraActive ? 'bg-emerald-500' : 'bg-slate-800'}`}></div>
             </div>
           </div>
           <div className="w-px h-3 bg-slate-800"></div>
           <p className="text-[9px] text-slate-600 font-mono tracking-tighter">BUILD_STABLE_445</p>
        </div>
      </footer>
    </div>
  );
};

export default App;
