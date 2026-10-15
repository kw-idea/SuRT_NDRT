// ISO §5.4.1 키패드 응답: 첫 ←/→ 는 중앙선 바로 왼쪽/오른쪽 영역을 하이라이트,
// 이후 한 칸씩 이동(양 끝에서 멈춤), ↑/↓ 로 확정.

export type KeyAction = 'left' | 'right' | 'confirm';

export function keyActionFromCode(code: string): KeyAction | null {
  switch (code) {
    case 'ArrowLeft':
    case 'Numpad4':
      return 'left';
    case 'ArrowRight':
    case 'Numpad6':
      return 'right';
    case 'ArrowUp':
    case 'ArrowDown':
    case 'Numpad8':
    case 'Numpad2':
    case 'Enter':
    case 'NumpadEnter':
      return 'confirm';
    default:
      return null;
  }
}

/** 하이라이트 이동. highlight = null 은 아직 표시 전 */
export function moveHighlight(highlight: number | null, action: 'left' | 'right', nStrips: number): number {
  const centerRight = nStrips / 2;
  if (highlight === null) return action === 'left' ? centerRight - 1 : centerRight;
  return action === 'left' ? Math.max(0, highlight - 1) : Math.min(nStrips - 1, highlight + 1);
}
