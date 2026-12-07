import { useState } from 'react';
import { FolderPlus, Folder } from 'lucide-react';

export default function CollectionManager() {
  const [collections, setCollections] = useState(['Favorites', 'Dinner Ideas', 'Holiday Baking']);
  const [newCol, setNewCol] = useState('');

  const addCollection = () => {
    if (newCol && !collections.includes(newCol)) {
      setCollections([...collections, newCol]);
      setNewCol('');
    }
  };

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
      <h3 className="font-bold text-lg mb-4 flex items-center gap-2"><Folder size={20} /> My Collections</h3>
      <div className="flex gap-2 mb-4">
        <input 
          value={newCol}
          onChange={(e) => setNewCol(e.target.value)}
          placeholder="New collection..."
          className="flex-1 p-2 border rounded-lg text-sm"
        />
        <button onClick={addCollection} className="bg-[var(--color-brand-primary)] text-white p-2 rounded-lg"><FolderPlus size={20} /></button>
      </div>
      <div className="space-y-2">
        {collections.map(col => (
          <div key={col} className="p-2 bg-gray-50 rounded-lg text-sm cursor-pointer hover:bg-gray-100">{col}</div>
        ))}
      </div>
    </div>
  );
}
