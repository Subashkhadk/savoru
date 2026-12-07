import React, { useMemo } from 'react';
import { motion } from 'framer-motion';

interface KujiParticlesProps {
  tier: 'S' | 'A' | 'B' | 'C' | string;
  count?: number;
}

interface ParticleData {
  id: number;
  angle: number;
  distance: number;
  size: number;
  color: string;
  duration: number;
  delay: number;
  shape: 'circle' | 'star' | 'diamond' | 'petal';
  rotation: number;
}

export default function KujiParticles({ tier, count }: KujiParticlesProps) {
  const isSTier = tier === 'S';
  const isATier = tier === 'A';
  const shouldRender = isSTier || isATier;
  const particleCount = count || (isSTier ? 56 : 40);

  const colors = useMemo(() => {
    if (isSTier) {
      // Celestial gold, radiant amber, bright champagne, pure starlight
      return ['#FDE047', '#EAB308', '#F59E0B', '#FEF08A', '#FFFBEB', '#D97706', '#FFFFFF'];
    }
    // A-Tier: Crimson fire, vibrant amber, vermilion, brilliant gold
    return ['#EF4444', '#F97316', '#F59E0B', '#DC2626', '#FDE047', '#FFEDD5'];
  }, [isSTier]);

  const particles: ParticleData[] = useMemo(() => {
    if (!shouldRender) return [];
    return Array.from({ length: particleCount }).map((_, i) => {
      const angle = (i / particleCount) * Math.PI * 2 + (Math.random() * 0.4 - 0.2);
      const distance = isSTier ? 140 + Math.random() * 260 : 110 + Math.random() * 200;
      const size = isSTier ? 6 + Math.random() * 12 : 5 + Math.random() * 9;
      const color = colors[Math.floor(Math.random() * colors.length)];
      const duration = 1.2 + Math.random() * 1.4;
      const delay = Math.random() * 0.25;
      const shapes: ParticleData['shape'][] = ['circle', 'diamond', 'star', 'petal'];
      const shape = shapes[Math.floor(Math.random() * shapes.length)];
      const rotation = Math.random() * 360;

      return {
        id: i,
        angle,
        distance,
        size,
        color,
        duration,
        delay,
        shape,
        rotation,
      };
    });
  }, [shouldRender, particleCount, isSTier, colors]);

  // Only render for S or A tier as requested
  if (!shouldRender) {
    return null;
  }

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-25 flex items-center justify-center">
      {/* 1. Ambient God Rays / Light Burst */}
      <motion.div
        initial={{ opacity: 0, scale: 0.2, rotate: 0 }}
        animate={{
          opacity: isSTier ? [0, 0.85, 0.6] : [0, 0.7, 0.4],
          scale: [0.3, 1.3, 1.2],
          rotate: [0, 180],
        }}
        transition={{ duration: 12, ease: 'linear', repeat: Infinity }}
        className={`absolute w-[600px] h-[600px] rounded-full blur-2xl ${
          isSTier
            ? 'bg-[radial-gradient(circle,_rgba(250,204,21,0.35)_0%,_rgba(217,119,6,0.15)_45%,_transparent_70%)]'
            : 'bg-[radial-gradient(circle,_rgba(239,68,68,0.3)_0%,_rgba(245,158,11,0.2)_50%,_transparent_70%)]'
        }`}
      />

      {/* 2. Expanding Shockwave Ring 1 */}
      <motion.div
        initial={{ scale: 0.1, opacity: 0.9 }}
        animate={{ scale: [0.1, 2.8], opacity: [0.95, 0] }}
        transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        className={`absolute rounded-full border-2 ${
          isSTier ? 'border-yellow-300 shadow-[0_0_30px_#facc15]' : 'border-red-400 shadow-[0_0_25px_#ef4444]'
        } w-64 h-64`}
      />

      {/* 3. Secondary Delayed Shockwave Ring for S-Tier */}
      {isSTier && (
        <motion.div
          initial={{ scale: 0.1, opacity: 0.9 }}
          animate={{ scale: [0.1, 3.2], opacity: [0.85, 0] }}
          transition={{ duration: 1.4, delay: 0.18, ease: 'easeOut' }}
          className="absolute rounded-full border border-amber-200/90 shadow-[0_0_40px_#fbbf24] w-52 h-52"
        />
      )}

      {/* 4. Radiant Light Beams / Sunburst for S-Tier */}
      {isSTier && (
        <motion.div
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: [0, 0.8, 0.5], scale: [0.5, 1.25, 1.15], rotate: 360 }}
          transition={{
            opacity: { duration: 0.8 },
            scale: { duration: 1.2 },
            rotate: { duration: 24, repeat: Infinity, ease: 'linear' },
          }}
          className="absolute w-[500px] h-[500px] opacity-75"
        >
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className="absolute top-1/2 left-1/2 w-full h-1 bg-gradient-to-r from-yellow-300/40 via-amber-400/20 to-transparent -translate-x-1/2 -translate-y-1/2 origin-center"
              style={{ transform: `translate(-50%, -50%) rotate(${idx * 30}deg)` }}
            />
          ))}
        </motion.div>
      )}

      {/* 5. Explosive Particle Spray */}
      {particles.map((p) => {
        const xTarget = Math.cos(p.angle) * p.distance;
        const yTarget = Math.sin(p.angle) * p.distance;

        return (
          <motion.div
            key={p.id}
            initial={{
              x: 0,
              y: 0,
              opacity: 1,
              scale: 0.2,
              rotate: 0,
            }}
            animate={{
              x: [0, xTarget * 0.9, xTarget],
              y: [0, yTarget * 0.9, yTarget + (isSTier ? 30 : 20)], // gentle gravity drift
              opacity: [1, 1, 0.8, 0],
              scale: [0.2, 1.4, 1, 0],
              rotate: [0, p.rotation + (p.angle > 0 ? 360 : -360)],
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              ease: [0.25, 0.46, 0.45, 0.94],
              times: [0, 0.4, 0.8, 1],
            }}
            className="absolute origin-center"
            style={{ width: p.size, height: p.size }}
          >
            {p.shape === 'circle' && (
              <div
                className="w-full h-full rounded-full shadow-lg"
                style={{
                  backgroundColor: p.color,
                  boxShadow: `0 0 12px ${p.color}`,
                }}
              />
            )}

            {p.shape === 'diamond' && (
              <div
                className="w-full h-full rotate-45 shadow-lg"
                style={{
                  backgroundColor: p.color,
                  boxShadow: `0 0 10px ${p.color}`,
                }}
              />
            )}

            {p.shape === 'star' && (
              <svg viewBox="0 0 24 24" className="w-full h-full fill-current drop-shadow-md" style={{ color: p.color }}>
                <polygon points="12,2 15,9 22,9 17,14 19,21 12,17 5,21 7,14 2,9 9,9" />
              </svg>
            )}

            {p.shape === 'petal' && (
              <div
                className="w-full h-full rounded-tl-full rounded-br-full opacity-90"
                style={{
                  backgroundColor: p.color,
                  boxShadow: `0 0 8px ${p.color}`,
                }}
              />
            )}
          </motion.div>
        );
      })}

      {/* 6. Floating Sakura / Gold Shimmer rising after burst */}
      {Array.from({ length: 18 }).map((_, idx) => {
        const xOffset = (Math.random() - 0.5) * 420;
        const initialY = 160 + Math.random() * 80;
        const targetY = -240 - Math.random() * 120;
        const duration = 2.4 + Math.random() * 1.6;
        const delay = 0.3 + Math.random() * 0.8;

        return (
          <motion.div
            key={`float-${idx}`}
            initial={{
              x: xOffset,
              y: initialY,
              opacity: 0,
              scale: 0.4,
              rotate: Math.random() * 180,
            }}
            animate={{
              y: [initialY, targetY],
              x: [xOffset, xOffset + (Math.sin(idx) * 40)],
              opacity: [0, 0.9, 0.7, 0],
              scale: [0.4, 1, 0.8, 0.2],
              rotate: [0, 360],
            }}
            transition={{
              duration,
              delay,
              ease: 'easeOut',
            }}
            className="absolute w-3 h-3 rounded-full pointer-events-none"
            style={{
              backgroundColor: isSTier ? '#FEF08A' : '#FCA5A5',
              boxShadow: isSTier ? '0 0 10px #F59E0B' : '0 0 10px #EF4444',
            }}
          />
        );
      })}
    </div>
  );
}
