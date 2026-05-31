'use client';

import { useState, useEffect, useRef } from 'react';

const MESSAGES = {
  welcome: ['Hi there! Let\'s build something! 🎉', 'Ready to play? Pick a shape! 🧱'],
  place: ['Wow! Great job! ⭐', 'That looks amazing! 🌟', 'You\'re a builder! 🏗️', 'Keep going! 💪'],
  color: ['Ooh, pretty colors! 🎨', 'I love that color! 💖', 'So beautiful! ✨'],
  delete: ['Oops! That\'s okay! 😊', 'Let\'s try something else! 🔄'],
  milestone: ['Your world is growing! 🌍', 'You built 5 things! 🎊', 'Amazing builder! 🏆'],
};

interface CompanionProps {
  event: 'welcome' | 'place' | 'color' | 'delete' | 'milestone';
  objectCount: number;
}

export function Companion({ event, objectCount }: CompanionProps) {
  const [message, setMessage] = useState('');
  const [visible, setVisible] = useState(true);
  const [bounce, setBounce] = useState(false);
  const triggerRef = useRef(0);

  useEffect(() => {
    triggerRef.current++;
    const msgs = MESSAGES[event];
    const msg = msgs[Math.floor(Math.random() * msgs.length)];
    setMessage(msg);
    setVisible(true);
    setBounce(true);

    const bounceTimer = setTimeout(() => setBounce(false), 500);
    const hideTimer = setTimeout(() => setVisible(false), 4000);

    return () => {
      clearTimeout(bounceTimer);
      clearTimeout(hideTimer);
    };
  }, [event, objectCount]);

  if (!visible) return null;

  return (
    <div className={`absolute bottom-28 left-1/2 -translate-x-1/2 z-30 transition-all duration-300 ${bounce ? 'animate-bounce' : ''}`}>
      <div className="flex items-end gap-2">
        <div className="text-5xl select-none">🐰</div>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl px-5 py-3 shadow-xl border-2 border-purple-200 max-w-[220px]">
          <p className="text-base font-bold text-gray-700">{message}</p>
        </div>
      </div>
    </div>
  );
}
