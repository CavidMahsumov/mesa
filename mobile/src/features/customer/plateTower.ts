import type { GameStart, Plate } from './gameApi';

// Serverdəki PlateTower.cs ilə eyni qaydalar: yalnız tam ədədlər, yoxsa xal serverdə fərqli çıxar.
export type TowerTop = { left: number; width: number; streak: number };
export type DropResult = {
  fell: boolean;
  perfect: boolean;
  // Ardıcıl düz boşqablara görə qüllə genişləndi.
  grown: boolean;
  top: TowerTop;
  // Sınıb düşən hissə (yoxdursa null).
  cut: { left: number; width: number } | null;
};

export const startTop = (game: GameStart): TowerTop => ({
  left: Math.trunc((game.fieldWidth - game.baseWidth) / 2),
  width: game.baseWidth,
  streak: 0,
});

// Boşqabın sol kənarı: 0 ilə fieldWidth−width arasında gedib-gəlir.
export function positionAt(plate: Plate, fieldWidth: number, width: number, time: number) {
  const range = fieldWidth - width;
  const travelled = ((plate.fromRight ? range : 0) + Math.trunc((plate.speed * time) / 1000)) % (2 * range);
  return travelled <= range ? travelled : 2 * range - travelled;
}

export function dropPlate(game: GameStart, plate: Plate, top: TowerTop, time: number): DropResult {
  const dropped = positionAt(plate, game.fieldWidth, top.width, time);
  const delta = dropped - top.left;

  if (Math.abs(delta) <= game.perfectTolerance) {
    const streak = top.streak + 1;
    if (streak % game.perfectStreak !== 0 || top.width >= game.baseWidth)
      return { fell: false, perfect: true, grown: false, top: { ...top, streak }, cut: null };
    const width = Math.min(game.baseWidth, top.width + game.streakGrowth);
    const left = Math.max(0, Math.min(game.fieldWidth - width, top.left - Math.trunc((width - top.width) / 2)));
    return { fell: false, perfect: true, grown: true, top: { left, width, streak }, cut: null };
  }

  const overlap = top.width - Math.abs(delta);
  if (overlap <= 0)
    return { fell: true, perfect: false, grown: false, top, cut: { left: dropped, width: top.width } };

  return {
    fell: false,
    perfect: false,
    grown: false,
    top: { left: Math.max(top.left, dropped), width: overlap, streak: 0 },
    cut: { left: delta > 0 ? dropped + overlap : dropped, width: Math.abs(delta) },
  };
}
