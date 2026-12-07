import { useState } from 'react';
import { aiService } from '../services/api';

export default function NutritionInfo({ recipe }: { recipe: any }) {
  const [nutrition, setNutrition] = useState<{calories: number, protein: number, carbs: number, fat: number} | null>(null);
  const [loading, setLoading] = useState(false);

  const getNutrition = async () => {
    setLoading(true);
    try {
      // In a real app, this calls the backend which calls Gemini
      // For now, we simulate a response.
      const response = await aiService.getNutrition(recipe);
      setNutrition(response.data);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-4">
      <button onClick={getNutrition} className="text-sm text-[var(--color-brand-primary)] hover:underline">
        {loading ? 'Estimating...' : 'Get Nutrition Estimate'}
      </button>
      {nutrition && (
        <div className="mt-2 text-sm grid grid-cols-2 gap-2 text-gray-600 bg-gray-50 p-2 rounded-lg">
          <p>Calories: {nutrition.calories}</p>
          <p>Protein: {nutrition.protein}g</p>
          <p>Carbs: {nutrition.carbs}g</p>
          <p>Fat: {nutrition.fat}g</p>
        </div>
      )}
    </div>
  );
}
