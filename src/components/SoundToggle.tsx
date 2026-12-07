import { Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';

export default function SoundToggle() {
  const [enabled, setEnabled] = useState(() => localStorage.getItem('soundEnabled') !== 'false');

  useEffect(() => {
    localStorage.setItem('soundEnabled', enabled.toString());
  }, [enabled]);

  return (
    <button onClick={() => setEnabled(!enabled)} className="text-gray-400 hover:text-white transition">
      {enabled ? <Volume2 size={24} /> : <VolumeX size={24} />}
    </button>
  );
}
