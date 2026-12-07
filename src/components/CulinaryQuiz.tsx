import { useState } from 'react';
import { HelpCircle } from 'lucide-react';

const quizData = {
  question: 'Where did the famous dish "Momo" originate?',
  options: ['Nepal', 'Japan', 'Italy', 'Mexico'],
  answer: 'Nepal'
};

export default function CulinaryQuiz() {
  const [selected, setSelected] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSelect = (option: string) => {
    setSelected(option);
    setFeedback(option === quizData.answer ? 'Correct!' : `Incorrect. The answer is ${quizData.answer}.`);
  };

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 mb-6">
      <div className="flex items-center gap-2 mb-4">
        <HelpCircle className="text-[var(--color-brand-highlight)]" />
        <h3 className="font-bold text-lg">Daily Cultural Quiz</h3>
      </div>
      <p className="mb-4">{quizData.question}</p>
      <div className="grid grid-cols-2 gap-2">
        {quizData.options.map(option => (
          <button 
            key={option}
            onClick={() => handleSelect(option)}
            disabled={!!feedback}
            className={`p-2 rounded-lg border ${selected === option ? 'bg-gray-100' : 'hover:bg-gray-50'}`}
          >
            {option}
          </button>
        ))}
      </div>
      {feedback && <p className="mt-4 font-semibold text-center">{feedback}</p>}
    </div>
  );
}
