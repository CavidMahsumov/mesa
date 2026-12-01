import { customerRequest } from './customerApi';

// speed — saniyədə neçə vahid gedir (sahənin eni fieldWidth), fromRight — sağ kənardan başlayır.
export type Plate = { speed: number; fromRight: boolean };

export type GameStatus = {
  enabled: boolean;
  canPlay: boolean;
  isGuest: boolean;
  alreadyAwarded: boolean;
  gamePoints: number;
  level: number;
  target: number;
  record: number | null;
};

export type GameStart = {
  sessionId: string;
  level: number;
  target: number;
  record: number | null;
  fieldWidth: number;
  baseWidth: number;
  perfectTolerance: number;
  perfectStreak: number;
  streakGrowth: number;
  plates: Plate[];
};

export type GameResult = {
  score: number;
  target: number;
  reachedTarget: boolean;
  isNewRecord: boolean;
  pointsAwarded: number;
  alreadyAwarded: boolean;
  isGuest: boolean;
  record: number;
};

export const getGameStatus = (qrToken: string) =>
  customerRequest<GameStatus>(`/api/customer/game?qrToken=${encodeURIComponent(qrToken)}`);

export const startGame = (qrToken: string) =>
  customerRequest<GameStart>('/api/customer/game/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qrToken }),
  });

// Xalı server hesablayır — yalnız hər boşqabın neçə millisaniyəyə buraxıldığı göndərilir.
export const finishGame = (sessionId: string, drops: number[]) =>
  customerRequest<GameResult>(`/api/customer/game/${encodeURIComponent(sessionId)}/finish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ drops }),
  });
