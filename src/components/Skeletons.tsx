import React from 'react';

export const FoodCardSkeleton: React.FC = () => {
  return (
    <div
      className="bg-white rounded-2xl shadow-sm overflow-hidden border border-gray-100 flex flex-col h-full"
      aria-hidden="true"
    >
      {/* Author header */}
      <div className="p-4 flex items-center gap-3">
        <div className="w-10 h-10 rounded-full shimmer-block flex-shrink-0" />
        <div className="space-y-1.5 flex-1">
          <div className="h-3.5 w-32 rounded-md shimmer-block" />
          <div className="h-2.5 w-20 rounded-md shimmer-block opacity-75" />
        </div>
      </div>

      {/* Hero dish image */}
      <div className="w-full h-64 sm:h-72 shimmer-block" />

      {/* Content body */}
      <div className="p-4 space-y-3 flex-1">
        <div className="h-6 w-3/5 rounded-lg shimmer-block" />
        <div className="h-3.5 w-2/5 rounded-md shimmer-block" />

        <div className="space-y-2 pt-1">
          <div className="h-3.5 w-full rounded-md shimmer-block" />
          <div className="h-3.5 w-5/6 rounded-md shimmer-block" />
        </div>

        {/* Nutrition strip */}
        <div className="h-12 w-full rounded-xl shimmer-block mt-2" />

        {/* Footer actions */}
        <div className="flex justify-between items-center pt-2">
          <div className="flex gap-3">
            <div className="h-6 w-14 rounded-lg shimmer-block" />
            <div className="h-6 w-10 rounded-lg shimmer-block" />
          </div>
          <div className="flex gap-3">
            <div className="h-6 w-6 rounded-lg shimmer-block" />
            <div className="h-6 w-6 rounded-lg shimmer-block" />
          </div>
        </div>
      </div>
    </div>
  );
};

export const ExploreMapSkeleton: React.FC = () => {
  return (
    <div
      className="absolute inset-0 z-20 bg-slate-900 flex flex-col justify-between p-4 overflow-hidden"
      aria-label="Loading interactive culinary map"
    >
      {/* Subtle animated map grid background */}
      <div className="absolute inset-0 shimmer-dark opacity-70" />
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.2) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Top overlay bar */}
      <div className="relative z-10 flex items-center justify-between">
        <div className="h-8 w-44 rounded-xl bg-slate-800/90 border border-slate-700/70 shimmer-dark" />
      </div>

      {/* Simulated floating culinary pins */}
      <div className="relative z-10 flex-1 flex items-center justify-center">
        <div className="relative w-full max-w-2xl h-48">
          <div className="absolute top-6 left-10 w-10 h-10 rounded-full bg-slate-700/80 border-2 border-slate-600 shimmer-dark" />
          <div className="absolute top-20 right-14 w-11 h-11 rounded-full bg-slate-700/80 border-2 border-slate-600 shimmer-dark" />
          <div className="absolute bottom-6 left-1/3 w-12 h-12 rounded-full bg-amber-500/20 border-2 border-amber-400/40 animate-pulse" />
          <div className="absolute bottom-10 right-1/4 w-9 h-9 rounded-full bg-slate-700/80 border-2 border-slate-600 shimmer-dark" />
        </div>
      </div>

      {/* Bottom status pill */}
      <div className="relative z-10 flex items-center justify-center">
        <div className="px-4 py-2 rounded-full bg-slate-800/90 border border-slate-700/80 text-xs font-semibold text-slate-300 flex items-center gap-2 shadow-lg">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          <span>Loading culinary map & regional pins...</span>
        </div>
      </div>
    </div>
  );
};

export const ExploreSpotCardSkeleton: React.FC = () => {
  return (
    <div
      className="bg-white rounded-3xl border border-gray-100 shadow-xs overflow-hidden flex flex-col"
      aria-hidden="true"
    >
      <div className="relative aspect-video shimmer-block" />
      <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="h-5 w-2/3 rounded-lg shimmer-block" />
            <div className="h-4 w-10 rounded-md shimmer-block" />
          </div>
          <div className="h-3.5 w-1/2 rounded-md shimmer-block" />
          <div className="h-3 w-full rounded-md shimmer-block mt-1" />
          <div className="h-3 w-4/5 rounded-md shimmer-block" />
        </div>

        <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
          <div className="h-3.5 w-24 rounded-md shimmer-block" />
          <div className="flex items-center gap-2">
            <div className="h-7 w-24 rounded-lg shimmer-block" />
            <div className="h-7 w-7 rounded-lg shimmer-block" />
          </div>
        </div>
      </div>
    </div>
  );
};
