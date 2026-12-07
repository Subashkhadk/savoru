import { useState } from 'react';
import { Sparkles, X } from 'lucide-react';

const substitutions: Record<string, string[]> = {
  'Butter': ['Coconut Oil', 'Applesauce', 'Margarine'],
  'Egg': ['Flaxseed meal + water', 'Yogurt', 'Banana'],
  'Milk': ['Almond milk', 'Soy milk', 'Oat milk'],
  'Sugar': ['Honey', 'Maple syrup', 'Stevia']
};

export default function IngredientSubstitution({ ingredient }: { ingredient: string }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!substitutions[ingredient]) return null;

  return (
    <div className="mt-2">
      <button 
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-1 text-sm text-[var(--color-brand-accent)] hover:underline"
      >
        <Sparkles size={14} /> Need substitute?
      </button>

      {isOpen && (
        <div className="fixed inset-0 bg-black/50 z-[1000] flex items-center justify-center p-4">
          <div className="bg-white p-6 rounded-2xl w-full max-w-sm">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-lg">Substitutes for {ingredient}</h3>
              <button onClick={() => setIsOpen(false)}><X size={20} /></button>
            </div>
            <ul className="space-y-2">
              {substitutions[ingredient].map(sub => (
                <li key={sub} className="p-2 bg-gray-50 rounded-lg">{sub}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
