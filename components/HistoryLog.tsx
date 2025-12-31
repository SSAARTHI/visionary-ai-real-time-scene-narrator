
import React, { useEffect, useRef } from 'react';
import { SceneDescription } from '../types';

interface HistoryLogProps {
  descriptions: SceneDescription[];
  isAnalyzing: boolean;
}

const HistoryLog: React.FC<HistoryLogProps> = ({ descriptions, isAnalyzing }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  
  const latest = descriptions[0];
  const history = descriptions.slice(1);

  // Auto-scroll logic could be added here, but manual scrolling is often preferred for history
  
  return (
    <div className="flex flex-col h-full bg-slate-900/50 rounded-2xl border border-slate-800 overflow-hidden shadow-2xl min-h-0">
      {/* LIVE DESCRIPTION AREA (FIXED AT TOP) */}
      <div className="p-6 border-b border-slate-800 bg-slate-800/40 shrink-0 shadow-lg relative z-10">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-indigo-500 animate-pulse"></span>
            <h3 className="text-xs font-black text-indigo-400 uppercase tracking-[0.2em]">Live Description</h3>
          </div>
          {isAnalyzing && (
            <div className="flex gap-1">
              <span className="w-1 h-1 bg-indigo-500 rounded-full animate-bounce"></span>
              <span className="w-1 h-1 bg-indigo-500 rounded-full animate-bounce [animation-delay:0.2s]"></span>
              <span className="w-1 h-1 bg-indigo-500 rounded-full animate-bounce [animation-delay:0.4s]"></span>
            </div>
          )}
        </div>
        
        {latest ? (
          <div className="animate-in fade-in slide-in-from-top-2 duration-500">
            <p className="text-xl font-bold text-white leading-tight">
              {latest.text}
            </p>
            <div className="mt-3 flex gap-2">
              <span className="text-[9px] bg-slate-700 text-slate-300 px-2 py-0.5 rounded border border-slate-600 uppercase font-bold tracking-tighter">
                {latest.analysis?.activity.replace(/_/g, ' ') || 'Observing'}
              </span>
              {latest.analysis?.isPersonVisible && (
                <span className="text-[9px] bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded border border-indigo-500/30 uppercase font-bold tracking-tighter">
                  Person Active
                </span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500 italic">Waiting for camera feed...</p>
        )}
      </div>

      {/* SCROLLABLE HISTORY AREA */}
      <div className="p-4 border-b border-slate-800 bg-slate-900/80 flex justify-between items-center shrink-0">
        <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Observation History</h3>
        <span className="text-[10px] text-slate-600 font-mono">{history.length} entries</span>
      </div>
      
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 space-y-4 scroll-smooth bg-slate-950/20"
      >
        {history.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-700 opacity-50 py-20">
            <svg className="w-8 h-8 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-[10px] uppercase tracking-widest">History Log Empty</p>
          </div>
        ) : (
          history.map((item) => (
            <div key={item.id} className="group flex gap-4 animate-in fade-in duration-300 hover:bg-slate-800/20 p-2 rounded-lg transition-colors">
              <div className="flex-shrink-0 flex flex-col items-center">
                <div className={`w-1.5 h-1.5 rounded-full mt-1.5 ${item.trigger === 'change' ? 'bg-cyan-600' : 'bg-slate-700'}`} />
                <div className="w-px flex-1 bg-slate-800 my-1" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[9px] font-mono text-slate-600">
                    {new Date(item.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                  <span className={`text-[8px] px-1 rounded uppercase font-black tracking-tighter ${item.trigger === 'change' ? 'bg-cyan-500/10 text-cyan-500' : 'bg-slate-800 text-slate-600'}`}>
                    {item.trigger}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-snug">
                  {item.text}
                </p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default HistoryLog;
