import { useState } from 'react';

// This is a simple in-memory store for demonstration.
// In production, this should be an API call to the Django backend.
const savedRecipes = new Set<string>();

export const useSavedRecipes = () => {
  const [saved, setSaved] = useState<string[]>(Array.from(savedRecipes));

  const toggleSave = (recipeId: string) => {
    if (savedRecipes.has(recipeId)) {
      savedRecipes.delete(recipeId);
    } else {
      savedRecipes.add(recipeId);
    }
    setSaved(Array.from(savedRecipes));
  };

  const isSaved = (recipeId: string) => saved.includes(recipeId);

  return { saved, toggleSave, isSaved };
};
