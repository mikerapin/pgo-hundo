import type { View } from '../lib/view';

export function JumpButtons({ jump }: { jump: View['jump'] }) {
  return (
    <div class="jump">
      {jump.map((j) => (
        <button
          type="button"
          key={j.sectionId}
          onClick={() => document.getElementById(j.sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        >
          {j.label}
        </button>
      ))}
    </div>
  );
}
